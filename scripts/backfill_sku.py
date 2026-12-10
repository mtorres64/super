#!/usr/bin/env python3
"""
Asigna un SKU correlativo (prefijo + numero) a los productos existentes que
todavia no tienen uno, y deja inicializado `sku_counters` para que las altas
nuevas (manuales o por import) continuen el correlativo sin pisar nada.

Por empresa:
  - prefijo: `configuration.sku_prefix` (default "PLS" si no esta configurado).
  - orden de asignacion: productos sin sku, por `created_at` ascendente (los
    mas viejos primero), para que el orden de alta se respete.
  - si la empresa ya tiene algun producto con sku, el contador arranca en el
    numero mas alto ya usado (nunca duplica).

Uso
---
  python scripts/backfill_sku.py                      # DRY-RUN (no escribe nada)
  python scripts/backfill_sku.py --apply               # asigna los SKU y escribe
  python scripts/backfill_sku.py --apply --empresa <id> # solo una empresa

Es idempotente: si se vuelve a correr, los productos que ya tienen sku se
saltean y el contador no se mueve de mas.
"""
import argparse
import asyncio
import re
import sys
from pathlib import Path

backend_path = Path(__file__).parent.parent / "backend"
sys.path.insert(0, str(backend_path))

from motor.motor_asyncio import AsyncIOMotorClient  # noqa: E402
from dotenv import load_dotenv  # noqa: E402
import os  # noqa: E402

load_dotenv(backend_path / ".env")


async def main() -> None:
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")  # consola Windows
    except Exception:
        pass

    ap = argparse.ArgumentParser(description="Backfill de SKU para productos existentes")
    ap.add_argument("--apply", action="store_true", help="Escribe los cambios (sin esto es dry-run)")
    ap.add_argument("--empresa", type=str, default=None, help="Filtra por empresa_id")
    args = ap.parse_args()

    client = AsyncIOMotorClient(os.environ["MONGO_URL"], tz_aware=True)
    db = client[os.environ["DB_NAME"]]

    empresa_filter = {"empresa_id": args.empresa} if args.empresa else {}
    empresa_ids = await db.products.distinct("empresa_id", empresa_filter)

    print("=" * 78)
    print(f"  {'DRY-RUN (no se escribe nada)' if not args.apply else 'APLICANDO CAMBIOS'}")
    print(f"  empresas a procesar: {len(empresa_ids)}")
    print("=" * 78)

    total_asignados = 0

    for empresa_id in empresa_ids:
        cfg = await db.configuration.find_one({"empresa_id": empresa_id}) or {}
        prefix = (cfg.get("sku_prefix") or "PLS").strip().upper() or "PLS"

        # Numero mas alto ya usado con ESTE prefijo, para no duplicar si se corre
        # mas de una vez o si ya hay productos con sku manual tipo PLS000123.
        max_numero = 0
        pattern = re.compile(rf"^{re.escape(prefix)}(\d+)$")
        async for p in db.products.find({"empresa_id": empresa_id, "sku": {"$ne": None}}, {"sku": 1}):
            m = pattern.match(p.get("sku") or "")
            if m:
                max_numero = max(max_numero, int(m.group(1)))

        counter_doc = await db.sku_counters.find_one({"empresa_id": empresa_id})
        counter = max(max_numero, (counter_doc or {}).get("ultimo_numero", 0))

        pendientes = await db.products.find(
            {"empresa_id": empresa_id, "$or": [{"sku": None}, {"sku": {"$exists": False}}, {"sku": ""}]},
            {"id": 1, "nombre": 1, "created_at": 1},
        ).sort("created_at", 1).to_list(None)

        if not pendientes:
            print(f"\n  [{empresa_id}] prefijo={prefix}  sin productos pendientes.")
            continue

        print(f"\n  [{empresa_id}] prefijo={prefix}  productos a asignar: {len(pendientes)}  (contador arranca en {counter})")

        for p in pendientes:
            counter += 1
            sku = f"{prefix}{counter:06d}"
            print(f"    {sku}  <-  {p.get('nombre', '')} ({p['id'][:8]})")
            if args.apply:
                await db.products.update_one({"id": p["id"], "empresa_id": empresa_id}, {"$set": {"sku": sku}})
            total_asignados += 1

        if args.apply:
            await db.sku_counters.update_one(
                {"empresa_id": empresa_id},
                {"$set": {"ultimo_numero": counter}},
                upsert=True,
            )

    print(f"\n  Total {'asignados' if args.apply else 'a asignar'}: {total_asignados}")
    if not args.apply:
        print("\n  (dry-run: volve a correr con --apply para escribir los cambios)")

    client.close()


if __name__ == "__main__":
    asyncio.run(main())
