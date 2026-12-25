from fastapi import FastAPI, APIRouter, HTTPException, Depends, status, UploadFile, File, Query, Request, Body
from fastapi.responses import StreamingResponse
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials, HTTPBasic, HTTPBasicCredentials
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import UpdateOne, ReturnDocument
import os
import io
import csv
import re
import json
import gc
import ctypes
import logging
from pathlib import Path
from pydantic import BaseModel, Field, root_validator
from typing import List, Optional
import uuid
from datetime import datetime, timezone, timedelta
import calendar
import jwt
from passlib.hash import bcrypt
from enum import Enum
import base64
import secrets
from openpyxl import Workbook
import mercadopago
import httpx
import asyncio
import time
import random
import smtplib
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
import unicodedata
from rapidfuzz import fuzz, process as fuzz_process
from afip import AfipService, encrypt_private_key, decrypt_private_key, extract_p12

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url, tz_aware=True, maxPoolSize=20)
db = client[os.environ['DB_NAME']]

# JWT settings
SECRET_KEY = os.environ.get('JWT_SECRET', 'your-secret-key-here')
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 480  # 8 horas — duración de un turno de trabajo

# MercadoPago settings
MP_ACCESS_TOKEN = os.environ.get('MP_ACCESS_TOKEN', '')
MP_TEST_PAYER_EMAIL = os.environ.get('MP_TEST_PAYER_EMAIL', '')
APP_URL = os.environ.get('APP_URL', 'http://localhost:8000')
FRONTEND_URL = os.environ.get('FRONTEND_URL', 'http://localhost:3000')
SUSCRIPCION_PRECIO = float(os.environ.get('SUSCRIPCION_PRECIO', '50000'))
SUSCRIPCION_PLAN_NOMBRE = os.environ.get('SUSCRIPCION_PLAN_NOMBRE', 'Plan Mensual')

# SMTP settings
SMTP_HOST = os.environ.get('SMTP_HOST', 'smtp.gmail.com')
SMTP_PORT = int(os.environ.get('SMTP_PORT', '587'))
SMTP_USER = os.environ.get('SMTP_USER', '')
SMTP_PASSWORD = os.environ.get('SMTP_PASSWORD', '')
EMAIL_FROM = os.environ.get('EMAIL_FROM', 'PULS <noreply@example.com>')

async def get_precio_suscripcion() -> float:
    doc = await db.system_config.find_one({"key": "suscripcion_precio"})
    return float(doc["value"]) if doc else SUSCRIPCION_PRECIO

async def get_plan_nombre_suscripcion() -> str:
    doc = await db.system_config.find_one({"key": "suscripcion_plan_nombre"})
    return doc["value"] if doc else SUSCRIPCION_PLAN_NOMBRE

async def get_whatsapp_numero() -> str:
    doc = await db.system_config.find_one({"key": "whatsapp_numero"})
    return doc["value"] if doc else "+5493815156095"

async def get_trial_dias() -> int:
    doc = await db.system_config.find_one({"key": "trial_dias"})
    return int(doc["value"]) if doc else 15

async def get_grace_days() -> int:
    doc = await db.system_config.find_one({"key": "grace_days"})
    return int(doc["value"]) if doc else 15

async def get_dias_alerta() -> list:
    doc = await db.system_config.find_one({"key": "dias_alerta"})
    return doc["value"] if doc else [10, 5]

async def get_descuento_anual_pct() -> int:
    doc = await db.system_config.find_one({"key": "descuento_anual_pct"})
    return int(doc["value"]) if doc else 20

async def get_precio_emprendedor() -> float:
    doc = await db.system_config.find_one({"key": "precio_emprendedor"})
    return float(doc["value"]) if doc else 30000.0

async def get_precio_profesional() -> float:
    doc = await db.system_config.find_one({"key": "precio_profesional"})
    return float(doc["value"]) if doc else 45000.0

async def get_precio_empresarial() -> float:
    doc = await db.system_config.find_one({"key": "precio_empresarial"})
    return float(doc["value"]) if doc else 60000.0

async def get_precio_por_tier(tier: str) -> float:
    if tier == "emprendedor":
        return await get_precio_emprendedor()
    elif tier == "empresarial":
        return await get_precio_empresarial()
    return await get_precio_profesional()

async def get_precio_tienda() -> float:
    doc = await db.system_config.find_one({"key": "precio_tienda"})
    return float(doc["value"]) if doc else 0.0

async def get_precio_sucursal_extra() -> float:
    doc = await db.system_config.find_one({"key": "precio_sucursal_extra"})
    return float(doc["value"]) if doc else 0.0

async def get_precio_pack_usuarios() -> float:
    doc = await db.system_config.find_one({"key": "precio_pack_usuarios"})
    return float(doc["value"]) if doc else 0.0

async def get_saas_nombre() -> str:
    doc = await db.system_config.find_one({"key": "saas_nombre"})
    return doc["value"] if doc else "PULS"

async def get_statement_descriptor() -> str:
    doc = await db.system_config.find_one({"key": "statement_descriptor"})
    return doc["value"] if doc else "SuperMarket POS"

async def get_smtp_config() -> dict:
    doc = await db.system_config.find_one({"key": "smtp_config"})
    if doc and isinstance(doc.get("value"), dict):
        return doc["value"]
    return {
        "host": SMTP_HOST,
        "port": SMTP_PORT,
        "user": SMTP_USER,
        "password": SMTP_PASSWORD,
        "from_address": EMAIL_FROM,
    }

def calcular_siguiente_vencimiento(dia_facturacion: int, meses: int, desde: datetime) -> datetime:
    """Mismo día del mes, n meses hacia adelante. Clamped al último día del mes si es necesario."""
    mes = desde.month + meses
    anio = desde.year + (mes - 1) // 12
    mes = ((mes - 1) % 12) + 1
    ultimo_dia = calendar.monthrange(anio, mes)[1]
    dia = min(dia_facturacion, ultimo_dia)
    tz = desde.tzinfo or timezone.utc
    return datetime(anio, mes, dia, 0, 0, 0, tzinfo=tz)

def calcular_periodo_inicio(dia_facturacion: int, meses: int, periodo_fin: datetime) -> datetime:
    """Inicio del período: dia_facturacion, meses meses antes de periodo_fin."""
    mes = periodo_fin.month - meses
    anio = periodo_fin.year + (mes - 1) // 12
    mes = ((mes - 1) % 12) + 1
    ultimo_dia = calendar.monthrange(anio, mes)[1]
    tz = periodo_fin.tzinfo or timezone.utc
    return datetime(anio, mes, min(dia_facturacion, ultimo_dia), 0, 0, 0, tzinfo=tz)

def _aplicar_renovacion(suscripcion: dict, meses: int, now: datetime):
    """Modelo 1 - aniversario: el vencimiento siempre cae en dia_facturacion del mes.
    Si está activa o venció dentro del periodo de gracia, extiende desde el vencimiento
    original (el cliente no pierde días). Más allá de la gracia, arranca desde now."""
    vencimiento = suscripcion["fecha_vencimiento"]
    if isinstance(vencimiento, str):
        vencimiento = datetime.fromisoformat(vencimiento)
    if not vencimiento.tzinfo:
        vencimiento = vencimiento.replace(tzinfo=timezone.utc)
    if vencimiento >= now or (now - vencimiento).days <= GRACE_DAYS:
        base = vencimiento
    else:
        base = now
    dia = suscripcion.get("dia_facturacion") or min(base.day, 28)
    nueva_fecha = calcular_siguiente_vencimiento(dia, meses, base)
    return base, nueva_fecha

DIAS_ALERTA = [10, 5]
GRACE_DAYS = 15  # Días de gracia para suscripciones pagas vencidas

async def generar_alertas_vencimiento() -> int:
    """Genera notificaciones para suscripciones próximas a vencer. Retorna cantidad generadas."""
    now = datetime.now(timezone.utc)
    dias_alerta = await get_dias_alerta()
    suscripciones = await db.suscripciones.find(
        {"status": {"$in": [SuscripcionStatus.TRIAL, SuscripcionStatus.ACTIVA]}}
    ).to_list(None)
    generadas = 0
    for sus in suscripciones:
        vencimiento = sus.get("fecha_vencimiento")
        if isinstance(vencimiento, str):
            vencimiento = datetime.fromisoformat(vencimiento)
        if vencimiento and not vencimiento.tzinfo:
            vencimiento = vencimiento.replace(tzinfo=timezone.utc)
        if not vencimiento:
            continue
        dias_restantes = (vencimiento - now).days
        empresa_id = sus["empresa_id"]
        periodo_ref = vencimiento.date().isoformat()
        plan_nombre = sus.get("plan_nombre", "Plan")
        status_label = "trial" if sus.get("status") == SuscripcionStatus.TRIAL else "suscripción"
        # Usar solo el threshold más urgente que aplique
        applicable = sorted([t for t in dias_alerta if dias_restantes <= t])
        if not applicable:
            continue
        threshold = applicable[0]  # el más chico = más urgente
        tipo = f"plan_por_vencer_{threshold}"
        existing = await db.notificaciones.find_one({
            "empresa_id": empresa_id,
            "tipo": tipo,
            "periodo_ref": periodo_ref,
        })
        if not existing:
            dias_str = f"Quedan {max(0, dias_restantes)} días" if dias_restantes >= 0 else "Ya venció"
            notif = Notificacion(
                empresa_id=empresa_id,
                tipo=tipo,
                titulo=f"Tu {status_label} vence pronto",
                mensaje=(
                    f"Tu {plan_nombre} vence el {vencimiento.strftime('%d/%m/%Y')}. "
                    f"{dias_str}. Renovalo para continuar usando el sistema."
                ),
                dias_restantes=max(0, dias_restantes),
                periodo_ref=periodo_ref,
            )
            await db.notificaciones.insert_one(notif.dict())
            generadas += 1
    return generadas

# Owner (system admin) credentials
OWNER_USERNAME = os.environ.get('OWNER_USERNAME', 'owner')
OWNER_PASSWORD = os.environ.get('OWNER_PASSWORD', 'owner1234')

# Security
security = HTTPBearer()

# Create the main app without a prefix
app = FastAPI()

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# Enums
class UserRole(str, Enum):
    ADMIN = "admin"
    CAJERO = "cajero"
    SUPERVISOR = "supervisor"

class PaymentMethod(str, Enum):
    EFECTIVO = "efectivo"
    TARJETA = "tarjeta"
    TRANSFERENCIA = "transferencia"

class PagoSplit(BaseModel):
    metodo: PaymentMethod
    monto: float

class ProductType(str, Enum):
    CODIGO_BARRAS = "codigo_barras"
    POR_PESO = "por_peso"

class ProductKind(str, Enum):
    NORMAL = "normal"
    COMBO = "combo"

class CashSessionStatus(str, Enum):
    ABIERTA = "abierta"
    CERRADA = "cerrada"

class MovementType(str, Enum):
    APERTURA = "apertura"
    VENTA = "venta"
    RETIRO = "retiro"
    CIERRE = "cierre"
    DEVOLUCION = "devolucion"

class SuscripcionStatus(str, Enum):
    TRIAL = "trial"
    ACTIVA = "activa"
    VENCIDA = "vencida"
    SUSPENDIDA = "suspendida"

# --- Email helpers ---
TD_DIGITO = (
    '<td width="10"></td>'
    '<td style="width:56px;height:64px;background:#ecfdf5;border:2px solid #10b981;'
    'border-radius:12px;text-align:center;vertical-align:middle;'
    'font-size:32px;font-weight:800;color:#065f46;">{d}</td>'
)

def _digitos_html(codigo: str) -> str:
    partes = []
    for d in codigo:
        partes.append(TD_DIGITO.format(d=d))
    return "".join(partes)

def _anio() -> str:
    return str(datetime.now().year)

def _build_email_html(titulo: str, subtitulo: str, codigo: str, nota_pie: str, saas_nombre: str = "PULS") -> str:
    return (
        '<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1"></head>'
        '<body style="margin:0;padding:0;background:#f3f4f6;font-family:\'Segoe UI\',Arial,sans-serif;">'
        '<table width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:40px 0;">'
        '<tr><td align="center">'
        '<table width="520" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:16px;'
        'overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08);">'
        # Header
        '<tr><td style="background:linear-gradient(135deg,#059669,#10b981);padding:36px 40px;text-align:center;">'
        '<div style="font-size:28px;font-weight:800;color:#ffffff;letter-spacing:-0.5px;">' + saas_nombre + '</div>'
        '<div style="font-size:13px;color:rgba(255,255,255,0.8);margin-top:4px;">Sistema de gesti\u00f3n para comercios</div>'
        '</td></tr>'
        # Cuerpo
        '<tr><td style="padding:40px 40px 32px;">'
        '<p style="margin:0 0 8px;font-size:22px;font-weight:700;color:#111827;">' + titulo + '</p>'
        '<p style="margin:0 0 28px;font-size:15px;color:#6b7280;line-height:1.6;">' + subtitulo + '</p>'
        '<table cellpadding="0" cellspacing="0" style="margin:0 auto 28px;"><tr>'
        + _digitos_html(codigo) +
        '</tr></table>'
        '<p style="margin:0;font-size:13px;color:#9ca3af;text-align:center;">' + nota_pie + '</p>'
        '</td></tr>'
        # Footer
        '<tr><td style="background:#f9fafb;padding:20px 40px;border-top:1px solid #e5e7eb;text-align:center;">'
        '<p style="margin:0;font-size:12px;color:#9ca3af;">'
        '\u00a9 ' + _anio() + ' ' + saas_nombre + ' \u00b7 Sistema de gesti\u00f3n para comercios'
        '</p></td></tr>'
        '</table></td></tr></table></body></html>'
    )

def _smtp_send(destinatario: str, subject: str, html: str, smtp_cfg: dict = None):
    cfg = smtp_cfg or {"host": SMTP_HOST, "port": SMTP_PORT, "user": SMTP_USER, "password": SMTP_PASSWORD, "from_address": EMAIL_FROM}
    host = cfg.get("host", SMTP_HOST)
    port = int(cfg.get("port", SMTP_PORT))
    user = cfg.get("user", SMTP_USER)
    password = cfg.get("password", SMTP_PASSWORD)
    from_address = cfg.get("from_address", EMAIL_FROM)
    msg = MIMEMultipart('alternative')
    msg['Subject'] = subject
    msg['From'] = from_address
    msg['To'] = destinatario
    msg.attach(MIMEText(html, 'html', 'utf-8'))
    if port == 465:
        with smtplib.SMTP_SSL(host, port) as server:
            server.login(user, password)
            server.sendmail(user, [destinatario], msg.as_string())
    else:
        with smtplib.SMTP(host, port) as server:
            server.ehlo()
            server.starttls()
            server.login(user, password)
            server.sendmail(user, [destinatario], msg.as_string())

def _send_email_otp_sync(destinatario: str, codigo: str, saas_nombre: str = "PULS", smtp_cfg: dict = None):
    html = _build_email_html(
        titulo="Verific\u00e1 tu correo",
        subtitulo=f"Us\u00e1 el siguiente c\u00f3digo para completar el registro de tu empresa en {saas_nombre}.<br>"
                  "V\u00e1lido por <strong style=\"color:#111827;\">10 minutos</strong>.",
        codigo=codigo,
        nota_pie="Si no solicitaste este c\u00f3digo, pod\u00e9s ignorar este mensaje.",
        saas_nombre=saas_nombre,
    )
    _smtp_send(destinatario, f"Tu código de verificación {saas_nombre}: {codigo}", html, smtp_cfg=smtp_cfg)

def _send_password_reset_sync(destinatario: str, codigo: str, saas_nombre: str = "PULS", smtp_cfg: dict = None):
    html = _build_email_html(
        titulo="Recuperar contrase\u00f1a",
        subtitulo="Recibimos una solicitud para restablecer la contrase\u00f1a de tu cuenta.<br>"
                  "Us\u00e1 este c\u00f3digo. V\u00e1lido por <strong style=\"color:#111827;\">15 minutos</strong>.",
        codigo=codigo,
        nota_pie="Si no solicitaste este cambio, pod\u00e9s ignorar este mensaje. Tu contrase\u00f1a no se modificar\u00e1.",
        saas_nombre=saas_nombre,
    )
    _smtp_send(destinatario, f"Recuperar contrase\u00f1a {saas_nombre}: {codigo}", html, smtp_cfg=smtp_cfg)

async def send_email_otp(destinatario: str, codigo: str):
    saas_nombre = await get_saas_nombre()
    smtp_cfg = await get_smtp_config()
    await asyncio.to_thread(_send_email_otp_sync, destinatario, codigo, saas_nombre, smtp_cfg)

async def send_password_reset_email(destinatario: str, codigo: str):
    saas_nombre = await get_saas_nombre()
    smtp_cfg = await get_smtp_config()
    await asyncio.to_thread(_send_password_reset_sync, destinatario, codigo, saas_nombre, smtp_cfg)

def _send_solicitud_notify_sync(empresa_nombre: str, admin_nombre: str, admin_email: str, telefono: str, smtp_cfg: dict = None):
    html = (
        '<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;background:#f9fafb;padding:32px;">'
        '<div style="max-width:480px;margin:0 auto;background:white;border-radius:12px;padding:32px;border:1px solid #e5e7eb;">'
        '<h2 style="color:#059669;margin-top:0;">Nueva solicitud de cuenta - PULS</h2>'
        f'<p style="margin:8px 0;"><strong>Empresa:</strong> {empresa_nombre}</p>'
        f'<p style="margin:8px 0;"><strong>Nombre:</strong> {admin_nombre}</p>'
        f'<p style="margin:8px 0;"><strong>Email:</strong> {admin_email}</p>'
        f'<p style="margin:8px 0;"><strong>Teléfono:</strong> {telefono}</p>'
        '<hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0;">'
        '<p style="color:#6b7280;font-size:12px;margin:0;">Contactar al cliente y crear su cuenta manualmente.</p>'
        '</div></body></html>'
    )
    _smtp_send("ing.torresma@gmail.com", f"Nueva solicitud PULS: {empresa_nombre}", html, smtp_cfg=smtp_cfg)

async def send_solicitud_notify(empresa_nombre: str, admin_nombre: str, admin_email: str, telefono: str):
    smtp_cfg = await get_smtp_config()
    await asyncio.to_thread(_send_solicitud_notify_sync, empresa_nombre, admin_nombre, admin_email, telefono, smtp_cfg)


class OTPEnviar(BaseModel):
    email: str

class OTPVerificar(BaseModel):
    email: str
    codigo: str

# ─── Módulos del sistema ──────────────────────────────────────────────────────

MODULES: dict[str, str] = {
    "pos":           "POS / Ventas",
    "caja":          "Caja",
    "inventario":    "Inventario",
    "clientes":      "Clientes",
    "facturacion":   "Facturación Electrónica",
    "reportes":      "Reportes de Ventas",
    "compras":       "Compras y Proveedores",
    "alertas_stock": "Alertas de Stock",
    "usuarios":      "Usuarios y Roles",
    "multi_sucursal":"Multi-sucursal",
    "configuracion": "Configuración",
    "notificaciones":"Notificaciones",
    "pedidosya":     "Catálogo PedidosYa",
}

PLAN_MODULES: dict[str, list[str]] = {
    "emprendedor": [
        "pos", "caja", "inventario", "notificaciones",
    ],
    "profesional": [
        "pos", "caja", "inventario", "clientes", "facturacion", "reportes", "compras",
        "alertas_stock", "usuarios", "configuracion", "notificaciones",
    ],
    "empresarial": [
        "pos", "caja", "inventario", "clientes", "facturacion", "reportes", "compras",
        "alertas_stock", "usuarios", "multi_sucursal", "configuracion", "notificaciones",
    ],
}

def calcular_modules_activos(plan_tipo: str, modules_extra: list, modules_removidos: list) -> list[str]:
    base = list(PLAN_MODULES.get(plan_tipo, PLAN_MODULES["profesional"]))
    activos = [m for m in base if m not in modules_removidos]
    for m in modules_extra:
        if m not in activos and m in MODULES:
            activos.append(m)
    return activos


# --- Memory helpers ---
# glibc (el allocator de C que usa Python en el contenedor de Railway) no le devuelve
# memoria al SO apenas la liberás: la retiene "por las dudas" para no tener que pedirla
# de nuevo. Resultado: un reporte o export pesado deja un piso de RSS más alto para
# siempre, aunque el garbage collector de Python ya liberó todo. malloc_trim(0) le pide
# a glibc explícitamente que devuelva ese excedente al SO. No existe en Windows (por eso
# el try/except), pero el contenedor de producción (python:3.12-slim / Debian) sí lo tiene.
try:
    _libc = ctypes.CDLL("libc.so.6")
except OSError:
    _libc = None

def _trim_memory() -> None:
    """Llamar después de un endpoint que movió mucha memoria (reportes, exports,
    importaciones) para que el pico no quede como piso permanente."""
    gc.collect()
    if _libc is not None:
        _libc.malloc_trim(0)


# --- Export helpers ---
# Antes cada endpoint de export armaba un pd.DataFrame en memoria (duplica el dataset:
# lista de dicts + DataFrame + buffer de escritura) solo para volcar filas planas a
# CSV/XLSX. Estos helpers escriben directo desde la lista de dicts, sin pasar por pandas.
def _rows_to_export_response(rows: List[dict], filename_base: str, format: str = "csv", sheet_name: str = "Datos") -> StreamingResponse:
    if format not in ("csv", "xlsx"):
        format = "csv"

    columns = list(rows[0].keys()) if rows else []

    if format == "xlsx":
        wb = Workbook(write_only=True)
        ws = wb.create_sheet(sheet_name)
        ws.append(columns)
        for row in rows:
            ws.append([row.get(c) for c in columns])
        output = io.BytesIO()
        wb.save(output)
        output.seek(0)
        del wb, rows
        _trim_memory()
        return StreamingResponse(
            output,
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": f"attachment; filename={filename_base}.xlsx"},
        )
    else:
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(columns)
        for row in rows:
            writer.writerow([row.get(c) for c in columns])
        csv_bytes = buf.getvalue().encode("utf-8-sig")
        del buf, rows
        _trim_memory()
        return StreamingResponse(
            io.BytesIO(csv_bytes),
            media_type="text/csv",
            headers={"Content-Disposition": f"attachment; filename={filename_base}.csv"},
        )


# Grupos de letras equivalentes para búsqueda sin distinción de acentos.
_ACCENT_GROUPS = [
    "aáàäâãAÁÀÄÂÃ", "eéèëêEÉÈËÊ", "iíìïîIÍÌÏÎ",
    "oóòöôõOÓÒÖÔÕ", "uúùüûUÚÙÜÛ", "nñNÑ", "cçCÇ",
]
_ACCENT_MAP = {ch: g for g in _ACCENT_GROUPS for ch in g}


def _accent_insensitive_pattern(text: str) -> str:
    """Regex donde cada vocal / ñ / ç matchea también sus variantes acentuadas,
    para que 'jamon' encuentre 'Jamón' y viceversa."""
    out = []
    for ch in text:
        group = _ACCENT_MAP.get(ch)
        out.append(f"[{re.escape(group)}]" if group else re.escape(ch))
    return "".join(out)


def _product_search_or(search: str) -> List[dict]:
    """Condiciones `$or` para buscar productos por nombre / código de barras.

    Búsqueda por tokens y sin distinción de acentos: cada palabra del término
    debe aparecer en el nombre (en cualquier orden), de modo que 'tortilla sin
    tac' encuentra 'Tortillas sin TACC' y 'jamon' encuentra 'Jamón'. El término
    completo también se prueba, literal, contra el código de barras.
    """
    term = (search or "").strip()
    if not term:
        return []
    tokens = term.split()
    if len(tokens) > 1:
        nombre_cond = {"$and": [
            {"nombre": {"$regex": _accent_insensitive_pattern(tok), "$options": "i"}}
            for tok in tokens
        ]}
    else:
        nombre_cond = {"nombre": {"$regex": _accent_insensitive_pattern(term), "$options": "i"}}
    return [
        nombre_cond,
        {"codigo_barras": {"$regex": re.escape(term), "$options": "i"}},
        {"sku": {"$regex": re.escape(term), "$options": "i"}},
    ]


async def _peek_next_sku(empresa_id: str) -> Optional[str]:
    """Devuelve el próximo SKU sugerido sin consumir el correlativo (solo para mostrarlo en la UI).
    None si la empresa tiene la función de SKU desactivada."""
    cfg = await db.configuration.find_one({"empresa_id": empresa_id}) or {}
    if not cfg.get("sku_enabled", True):
        return None
    prefix = (cfg.get("sku_prefix") or "PLS").strip().upper() or "PLS"
    counter = await db.sku_counters.find_one({"empresa_id": empresa_id})
    numero = (counter["ultimo_numero"] if counter else 0) + 1
    return f"{prefix}{numero:06d}"


async def _generate_next_sku(empresa_id: str) -> str:
    """Genera el próximo SKU correlativo de forma atómica (consume el contador)."""
    cfg = await db.configuration.find_one({"empresa_id": empresa_id}) or {}
    prefix = (cfg.get("sku_prefix") or "PLS").strip().upper() or "PLS"
    counter = await db.sku_counters.find_one_and_update(
        {"empresa_id": empresa_id},
        {"$inc": {"ultimo_numero": 1}},
        upsert=True,
        return_document=ReturnDocument.AFTER,
    )
    return f"{prefix}{counter['ultimo_numero']:06d}"


# --- Reportes helpers ---
def _validar_rango_fechas(desde_local: datetime, hasta_local: datetime, max_dias: int = 92) -> None:
    """Evita que un reporte sin paginar traiga años de ventas a memoria de una sola vez."""
    if hasta_local < desde_local:
        raise HTTPException(status_code=400, detail="fecha_hasta no puede ser anterior a fecha_desde")
    if (hasta_local - desde_local).days > max_dias:
        raise HTTPException(
            status_code=400,
            detail=f"El rango de fechas no puede superar los {max_dias} días. Elegí un período más corto."
        )


def _prefix_query_fields(q: dict, prefix: str) -> dict:
    """Reescribe un filtro de `sales` para aplicarlo sobre el sub-documento `prefix`
    de un doc ya unido (p. ej. tras un $lookup de sales dentro de sale_returns o
    credit_notes), sin tener que pasarle a Mongo la lista de IDs de venta ya filtradas."""
    out = {}
    for k, v in q.items():
        if k == "$or":
            out["$or"] = [_prefix_query_fields(clause, prefix) for clause in v]
        else:
            out[f"{prefix}.{k}"] = v
    return out


# --- Empresa models ---
class Empresa(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    nombre: str
    email_verificado: bool = False
    activo: bool = True
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class EmpresaRegister(BaseModel):
    empresa_nombre: str
    admin_nombre: str
    admin_email: str
    admin_password: str
    otp_token: str

class EmpresaSolicitud(BaseModel):
    empresa_nombre: str
    admin_nombre: str
    admin_email: str
    telefono: str

class OwnerCreateCliente(BaseModel):
    empresa_nombre: str
    admin_nombre: str
    admin_email: str
    admin_password: str

# --- Subscription models ---
class Suscripcion(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    empresa_id: str
    plan_nombre: str = "Plan Mensual"
    precio: float = 0.0
    moneda: str = "ARS"
    status: SuscripcionStatus = SuscripcionStatus.TRIAL
    fecha_inicio: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    fecha_vencimiento: datetime
    dia_facturacion: Optional[int] = None
    plan_tipo: str = "mensual"               # periodo de facturación: "mensual" | "anual"
    plan_tier: str = "empresarial"           # nivel de plan: "emprendedor" | "profesional" | "empresarial"
    fue_pagada: bool = False
    tipo_cobro: str = "manual"               # "manual" | "automatico"
    mp_preapproval_id: Optional[str] = None  # ID del preapproval en MP (débito automático)
    modules_extra: List[str] = Field(default_factory=list)     # módulos añadidos por owner
    modules_removidos: List[str] = Field(default_factory=list) # módulos quitados por owner
    addon_tienda: bool = False
    sucursales_extra: int = 0       # sucursales adicionales sobre las 3 base del plan empresarial
    usuarios_extra_packs: int = 0   # packs de 5 usuarios adicionales sobre los 15 base
    descuento_pct: int = 0          # porcentaje de descuento personalizado asignado por owner (0-100)
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class PagoSuscripcion(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    empresa_id: str
    monto: float
    moneda: str = "ARS"
    estado: str  # pending, approved, rejected, cancelled
    concepto: str
    mp_payment_id: Optional[str] = None
    mp_preference_id: Optional[str] = None
    mp_preapproval_id: Optional[str] = None  # Vinculado si el pago es de débito automático
    origen: str = "manual"                   # "manual" | "preapproval"
    plan_tipo: str = "mensual"
    plan_tier: Optional[str] = None          # "emprendedor" | "profesional" | "empresarial"
    addon_tienda: bool = False
    sucursales_extra: int = 0
    usuarios_extra_packs: int = 0
    fecha: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    periodo_inicio: Optional[datetime] = None
    periodo_fin: Optional[datetime] = None

class Notificacion(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    empresa_id: str
    tipo: str  # "plan_por_vencer_10", "plan_por_vencer_5"
    titulo: str
    mensaje: str
    leida: bool = False
    dias_restantes: Optional[int] = None
    periodo_ref: str = ""  # fecha_vencimiento ISO date para deduplicación
    fecha: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

# Models
class Branch(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    empresa_id: str
    nombre: str
    direccion: str
    telefono: Optional[str] = None
    activo: bool = True
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class BranchCreate(BaseModel):
    nombre: str
    direccion: str
    telefono: Optional[str] = None
    margen_ajuste: Optional[float] = None  # % de ajuste sobre precios de referencia al crear

class BranchUpdate(BaseModel):
    nombre: Optional[str] = None
    direccion: Optional[str] = None
    telefono: Optional[str] = None
    activo: Optional[bool] = None

class CashSession(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    empresa_id: str
    branch_id: str
    user_id: str
    monto_inicial: float
    monto_ventas: float = 0.0
    monto_retiros: float = 0.0
    monto_final: Optional[float] = None
    monto_esperado: Optional[float] = None
    diferencia: Optional[float] = None
    status: CashSessionStatus = CashSessionStatus.ABIERTA
    fecha_apertura: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    fecha_cierre: Optional[datetime] = None
    observaciones: Optional[str] = None

class CashSessionCreate(BaseModel):
    monto_inicial: float
    observaciones: Optional[str] = None
    branch_id: Optional[str] = None

class CashSessionClose(BaseModel):
    monto_final: float
    observaciones: Optional[str] = None

class CashSessionHistory(BaseModel):
    id: str
    empresa_id: str
    branch_id: str
    branch_nombre: str
    user_id: str
    user_nombre: str
    monto_inicial: float
    monto_ventas: float = 0
    monto_retiros: float = 0
    monto_final: Optional[float] = None
    diferencia: Optional[float] = None
    status: CashSessionStatus
    fecha_apertura: datetime
    fecha_cierre: Optional[datetime] = None
    observaciones: Optional[str] = None

class CashMovement(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    empresa_id: str
    session_id: str
    tipo: MovementType
    monto: float
    descripcion: str
    venta_id: Optional[str] = None
    fecha: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class BranchProduct(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    empresa_id: str
    product_id: str
    branch_id: str
    precio: float
    precio_por_peso: Optional[float] = None
    stock: int = 0
    stock_minimo: int = 10
    margen: Optional[float] = None
    costo: Optional[float] = None
    margen_pedidosya: Optional[float] = None
    activo_pedidosya: Optional[bool] = None
    activo: bool = True
    ubicacion: Optional[str] = None  # ubicación/casillero del producto en esta sucursal (ej: DES00123)
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class BranchProductCreate(BaseModel):
    product_id: str
    branch_id: Optional[str] = None
    precio: float
    precio_por_peso: Optional[float] = None
    stock: int = 0
    stock_minimo: int = 10
    margen: Optional[float] = None
    costo: Optional[float] = None
    ubicacion: Optional[str] = None

class BranchProductUpdate(BaseModel):
    precio: Optional[float] = None
    precio_por_peso: Optional[float] = None
    stock: Optional[int] = None
    stock_minimo: Optional[int] = None
    margen: Optional[float] = None
    costo: Optional[float] = None
    activo: Optional[bool] = None
    ubicacion: Optional[str] = None

class BranchProductBulkDeleteRequest(BaseModel):
    ids: Optional[List[str]] = None
    branch_id: Optional[str] = None
    delete_all: bool = False
    search: Optional[str] = None

class BranchLocation(BaseModel):
    """Ubicación física dentro de una sucursal (casillero, estante, gabeta, etc.)."""
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    empresa_id: str
    branch_id: str
    codigo: str
    descripcion: Optional[str] = None
    etiquetas: List[str] = []
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class BranchLocationCreate(BaseModel):
    codigo: str
    descripcion: Optional[str] = None
    etiquetas: List[str] = []

class BranchLocationUpdate(BaseModel):
    codigo: Optional[str] = None
    descripcion: Optional[str] = None
    etiquetas: Optional[List[str]] = None

class BranchLocationCopyRequest(BaseModel):
    source_branch_id: str

class Configuration(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    empresa_id: str
    # Company Information
    company_name: str = "SuperMarket POS"
    company_address: str = ""
    company_phone: str = ""
    company_email: str = ""
    company_tax_id: str = ""

    # Tax & Financial Settings
    tax_rate: float = 0.12  # 12% default
    currency_symbol: str = "$"
    currency_code: str = "USD"
    redondeo_precio: int = 100  # 0 = sin redondeo

    # POS Settings
    sounds_enabled: bool = True
    auto_focus_barcode: bool = True
    barcode_scan_timeout: int = 100  # milliseconds
    unified_barcode_search: bool = False
    receipt_footer_text: str = "¡Gracias por su compra!"

    # Inventory Settings
    default_minimum_stock: int = 10
    low_stock_alert_enabled: bool = True
    auto_update_inventory: bool = True
    allow_negative_stock: bool = False  # sólo aplica si auto_update_inventory está activo
    auto_update_prices: bool = True
    sku_enabled: bool = True
    sku_prefix: str = "PLS"
    ubicacion_enabled: bool = False

    # System Settings
    date_format: str = "DD/MM/YYYY"
    time_format: str = "24h"
    language: str = "es"
    session_duration_minutes: int = 480

    # Receipt Settings
    print_receipt_auto: bool = False
    show_receipt_after_sale: bool = True
    receipt_width: int = 80  # characters
    receipt_format: str = "ticket"  # "ticket" | "a4"

    # Pagination Settings
    items_per_page: int = 10

    # Search History
    search_history_count: int = 3  # 0 = disabled

    # POS Display Settings
    product_view_mode: str = "cards"  # "cards" | "rows"
    pedidosya_mostrar_fotos_pos: bool = True  # si el POS muestra la foto de PedidosYa de fondo en las cards

    # Company Branding
    company_logo: Optional[str] = None  # URL or base64 of logo

    # Color Theme
    primary_color: Optional[str] = None
    secondary_color: Optional[str] = None
    tertiary_color: Optional[str] = None

    # Payment Method Adjustments (percentage: -5 = 5% discount, +3 = 3% surcharge)
    payment_method_adjustments: dict = Field(default_factory=lambda: {
        "efectivo": 0.0,
        "tarjeta": 0.0,
        "transferencia": 0.0
    })
    pago_dividido_habilitado: bool = False

    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class ConfigurationUpdate(BaseModel):
    company_name: Optional[str] = None
    company_address: Optional[str] = None
    company_phone: Optional[str] = None
    company_email: Optional[str] = None
    company_tax_id: Optional[str] = None
    tax_rate: Optional[float] = None
    currency_symbol: Optional[str] = None
    currency_code: Optional[str] = None
    redondeo_precio: Optional[int] = None
    sounds_enabled: Optional[bool] = None
    auto_focus_barcode: Optional[bool] = None
    barcode_scan_timeout: Optional[int] = None
    unified_barcode_search: Optional[bool] = None
    receipt_footer_text: Optional[str] = None
    default_minimum_stock: Optional[int] = None
    low_stock_alert_enabled: Optional[bool] = None
    auto_update_inventory: Optional[bool] = None
    allow_negative_stock: Optional[bool] = None
    auto_update_prices: Optional[bool] = None
    sku_enabled: Optional[bool] = None
    sku_prefix: Optional[str] = None
    ubicacion_enabled: Optional[bool] = None
    date_format: Optional[str] = None
    time_format: Optional[str] = None
    language: Optional[str] = None
    session_duration_minutes: Optional[int] = None
    print_receipt_auto: Optional[bool] = None
    show_receipt_after_sale: Optional[bool] = None
    receipt_width: Optional[int] = None
    receipt_format: Optional[str] = None
    items_per_page: Optional[int] = None
    search_history_count: Optional[int] = None
    product_view_mode: Optional[str] = None
    pedidosya_mostrar_fotos_pos: Optional[bool] = None
    company_logo: Optional[str] = None
    primary_color: Optional[str] = None
    secondary_color: Optional[str] = None
    tertiary_color: Optional[str] = None
    payment_method_adjustments: Optional[dict] = None
    pago_dividido_habilitado: Optional[bool] = None

class User(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    empresa_id: str
    nombre: str
    email: str
    rol: UserRole
    branch_ids: List[str] = []
    active_branch_id: Optional[str] = None
    activo: bool = True
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    @root_validator(pre=True)
    def migrate_branch_id(cls, values):
        if not values.get('branch_ids') and values.get('branch_id'):
            values['branch_ids'] = [values['branch_id']]
        return values

    @property
    def branch_id(self) -> Optional[str]:
        active = self.active_branch_id
        if active:
            # Admin puede operar en cualquier sucursal seleccionada, otros solo en las asignadas
            if self.rol == UserRole.ADMIN or active in self.branch_ids:
                return active
        if len(self.branch_ids) == 1:
            return self.branch_ids[0]
        return None

    def dict(self, **kwargs):
        d = super().dict(**kwargs)
        d['branch_id'] = self.branch_id
        return d

class UserCreate(BaseModel):
    nombre: str
    email: str
    password: str
    rol: UserRole
    branch_ids: List[str] = []

class UserUpdate(BaseModel):
    nombre: Optional[str] = None
    email: Optional[str] = None
    rol: Optional[UserRole] = None
    branch_ids: Optional[List[str]] = None
    activo: Optional[bool] = None

class UserLogin(BaseModel):
    email: str
    password: str

class Token(BaseModel):
    access_token: str
    token_type: str
    user: User

class Category(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    empresa_id: str
    nombre: str
    descripcion: Optional[str] = None
    icono: Optional[str] = None
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class CategoryCreate(BaseModel):
    nombre: str
    descripcion: Optional[str] = None
    icono: Optional[str] = None

class ComboItem(BaseModel):
    product_id: str
    cantidad: float = 1.0

class Product(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    empresa_id: str
    nombre: str
    codigo_barras: Optional[str] = None
    sku: Optional[str] = None
    tipo: ProductType
    kind: ProductKind = ProductKind.NORMAL
    precio: float
    precio_por_peso: Optional[float] = None
    categoria_id: str
    stock: int = 0
    stock_minimo: int = 10
    control_stock: bool = True
    combo_items: List[ComboItem] = []
    activo: bool = True
    imagen_pedidosya: Optional[str] = None
    ubicacion: Optional[str] = None  # ubicación/casillero por defecto (referencia; la real es por sucursal)
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class ProductCreate(BaseModel):
    nombre: str
    codigo_barras: Optional[str] = None
    sku: Optional[str] = None
    tipo: ProductType
    kind: ProductKind = ProductKind.NORMAL
    precio: float
    precio_por_peso: Optional[float] = None
    categoria_id: str
    stock: int = 0
    stock_minimo: int = 10
    control_stock: bool = True
    combo_items: List[ComboItem] = []
    precio_costo: Optional[float] = None
    ubicacion: Optional[str] = None

class ProductUpdate(BaseModel):
    nombre: Optional[str] = None
    codigo_barras: Optional[str] = None
    sku: Optional[str] = None
    tipo: Optional[ProductType] = None
    kind: Optional[ProductKind] = None
    precio: Optional[float] = None
    precio_por_peso: Optional[float] = None
    categoria_id: Optional[str] = None
    stock: Optional[int] = None
    stock_minimo: Optional[int] = None
    control_stock: Optional[bool] = None
    combo_items: Optional[List[ComboItem]] = None
    activo: Optional[bool] = None
    precio_costo: Optional[float] = None
    ubicacion: Optional[str] = None

class BulkDeleteRequest(BaseModel):
    ids: Optional[List[str]] = None
    delete_all: bool = False
    search: Optional[str] = None

class BulkUpdateControlStockRequest(BaseModel):
    ids: Optional[List[str]] = None
    delete_all: bool = False
    search: Optional[str] = None
    control_stock: bool

class SaleItem(BaseModel):
    producto_id: str
    nombre: Optional[str] = None
    cantidad: float
    precio_unitario: float
    # Precio de catálogo antes del descuento por ítem (None si no tuvo descuento,
    # en cuyo caso es igual a precio_unitario). Se usa para mostrar en el ticket
    # el precio de lista + el % de descuento, aunque precio_unitario/subtotal ya
    # vengan netos.
    precio_unitario_bruto: Optional[float] = None
    # Costo unitario del producto al momento de la venta (snapshot). Permite que el
    # reporte de márgenes calcule la ganancia histórica real, sin que un cambio de
    # costo posterior recalcule para atrás ventas ya realizadas.
    costo_unitario: Optional[float] = None
    subtotal: Optional[float] = None
    total: Optional[float] = None
    descuento: Optional[float] = 0.0
    # Si el stock efectivamente se descontó al confirmar la venta (False si se vendió sin
    # stock suficiente con "Permitir venta sin stock" activo). None = no aplica (producto sin
    # control de stock, o es un combo y el detalle está en combo_components_deducted).
    stock_deducted: Optional[bool] = True
    # Para productos kind=combo: qué componentes (product_id) se descontaron realmente.
    combo_components_deducted: Optional[dict] = None

    @property
    def total_item(self):
        return self.subtotal or self.total or 0

class Sale(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    empresa_id: str
    cajero_id: str
    branch_id: str
    session_id: Optional[str] = None
    items: List[SaleItem]
    subtotal: float
    impuestos: float = 0.0
    total: float
    metodo_pago: PaymentMethod
    fecha: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    numero_factura: str
    estado: str = "activo"
    # Campos AFIP/ARCA
    cae: Optional[str] = None
    cae_vencimiento: Optional[str] = None       # formato "AAAAMMDD"
    afip_estado: str = "no_configurado"          # no_configurado | autorizado | contingencia | error
    afip_error: Optional[str] = None
    tipo_comprobante: Optional[int] = None       # None=Ticket, 1=Factura A, 6=Factura B, 11=Factura C
    nro_comprobante_afip: Optional[int] = None
    cuit_receptor: Optional[str] = None
    cliente_id: Optional[str] = None
    descuento: float = 0.0
    descuento_items: float = 0.0
    impuestos_extra_total: float = 0.0
    condicion_iva_receptor: Optional[str] = None
    observaciones_comprobante: Optional[str] = None
    pagos: Optional[List[PagoSplit]] = None
    factura_payload: Optional[dict] = None      # Datos mínimos AFIP/ARCA para generación de comprobante
    # Marca manual del cajero: el cliente retiró/pagó en mostrador un pedido que había hecho por la
    # app de PedidosYa. Es solo una etiqueta local para reportes/conciliación — no dispara ningún
    # llamado a la API de PedidosYa (el catálogo no tiene un endpoint de "marcar pedido vendido").
    vendido_pedidosya: bool = False

class SaleCreate(BaseModel):
    items: List[SaleItem]
    metodo_pago: PaymentMethod
    pagos: Optional[List[PagoSplit]] = None
    tipo_comprobante: Optional[int] = None      # si None → usa default de AfipConfig
    cuit_receptor: Optional[str] = None         # requerido si tipo_comprobante = 1
    cliente_id: Optional[str] = None
    descuento: Optional[float] = 0.0
    descuento_items: Optional[float] = 0.0
    impuestos_extra_total: Optional[float] = 0.0
    condicion_iva_receptor: Optional[str] = None
    observaciones_comprobante: Optional[str] = None
    vendido_pedidosya: Optional[bool] = False

# ─── Modelos AFIP/ARCA ────────────────────────────────────────────────────────

class AfipConfig(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    empresa_id: str
    cuit: str
    punto_venta: int = 1
    ambiente: str = "homologacion"              # "homologacion" | "produccion"
    tipo_comprobante_default: int = 6           # 1=A, 6=B, 11=C
    razon_social: str = ""
    # Datos fiscales del emisor (requeridos para generar comprobante)
    domicilio_fiscal: Optional[str] = None      # Dirección fiscal del comercio
    condicion_iva_emisor: str = "RI"            # RI=Resp.Inscripto, MO=Monotributista, EX=Exento
    inicio_actividades: Optional[str] = None    # Formato dd/mm/yyyy
    iibb: Optional[str] = None                  # Nro. Ingresos Brutos o "CM" (Conv. Multilateral)
    concepto_default: int = 1                   # 1=Productos, 2=Servicios, 3=Productos y Servicios
    cert_pem: Optional[str] = None              # Certificado X.509 en PEM codificado en base64
    key_pem_encrypted: Optional[str] = None     # Private key cifrada con Fernet
    activo: bool = True
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class AfipConfigCreate(BaseModel):
    cuit: str
    punto_venta: int = 1
    ambiente: str = "homologacion"
    tipo_comprobante_default: int = 6
    razon_social: Optional[str] = ""
    domicilio_fiscal: Optional[str] = None
    condicion_iva_emisor: Optional[str] = "RI"
    inicio_actividades: Optional[str] = None
    iibb: Optional[str] = None
    concepto_default: Optional[int] = 1

class AfipConfigUpdate(BaseModel):
    cuit: Optional[str] = None
    punto_venta: Optional[int] = None
    ambiente: Optional[str] = None
    tipo_comprobante_default: Optional[int] = None
    razon_social: Optional[str] = None
    domicilio_fiscal: Optional[str] = None
    condicion_iva_emisor: Optional[str] = None
    inicio_actividades: Optional[str] = None
    iibb: Optional[str] = None
    concepto_default: Optional[int] = None

class ReturnItemCreate(BaseModel):
    producto_id: str
    cantidad: float

class ReturnCreate(BaseModel):
    items: List[ReturnItemCreate]
    motivo: Optional[str] = None

class RetryNcRequest(BaseModel):
    cuit_receptor: Optional[str] = None

class SaleReturn(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    empresa_id: str
    sale_id: str
    cajero_id: str
    items: List[SaleItem]
    total: float
    motivo: Optional[str] = None
    fecha: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    numero_devolucion: str

class CreditNote(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    empresa_id: str
    sale_id: str
    return_id: str
    cajero_id: str
    numero_nota_credito: str
    numero_factura_original: str
    items: List[SaleItem]
    total: float
    motivo: Optional[str] = None
    fecha: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    tipo: str  # "parcial" | "total"
    # Campos AFIP (3=NC-A, 8=NC-B, 13=NC-C)
    cae: Optional[str] = None
    cae_vencimiento: Optional[str] = None
    afip_estado: str = "no_aplica"
    tipo_comprobante_nc: Optional[int] = None
    nro_comprobante_afip: Optional[int] = None
    afip_error: Optional[str] = None

# --- Proveedor models ---
class Proveedor(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    empresa_id: str
    nombre: str
    ruc_cuit: Optional[str] = None
    email: Optional[str] = None
    telefono: Optional[str] = None
    direccion: Optional[str] = None
    activo: bool = True
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class ProveedorCreate(BaseModel):
    nombre: str
    ruc_cuit: Optional[str] = None
    email: Optional[str] = None
    telefono: Optional[str] = None
    direccion: Optional[str] = None

class ProveedorUpdate(BaseModel):
    nombre: Optional[str] = None
    ruc_cuit: Optional[str] = None
    email: Optional[str] = None
    telefono: Optional[str] = None
    direccion: Optional[str] = None
    activo: Optional[bool] = None

# --- Compra models ---
class CompraItem(BaseModel):
    descripcion: str
    cantidad: float
    precio_unitario: float
    subtotal: float
    product_id: Optional[str] = None
    actualizar_precio: bool = False
    nuevo_precio: Optional[float] = None
    nuevo_margen: Optional[float] = None
    costo_anterior: Optional[float] = None

class Compra(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    empresa_id: str
    sucursal_id: Optional[str] = None
    proveedor_id: Optional[str] = None
    proveedor_nombre: Optional[str] = None
    numero_factura: Optional[str] = None
    fecha: datetime
    items: List[CompraItem] = []
    subtotal: float
    impuestos: float = 0.0
    total: float
    notas: Optional[str] = None
    distribuciones: List[dict] = []
    registrado_por: str
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class CompraCreate(BaseModel):
    sucursal_id: Optional[str] = None
    proveedor_id: Optional[str] = None
    numero_factura: Optional[str] = None
    fecha: datetime
    items: List[CompraItem] = []
    subtotal: float
    impuestos: float = 0.0
    total: float
    notas: Optional[str] = None

class CompraUpdate(BaseModel):
    sucursal_id: Optional[str] = None
    proveedor_id: Optional[str] = None
    numero_factura: Optional[str] = None
    fecha: Optional[datetime] = None
    items: Optional[List[CompraItem]] = None
    subtotal: Optional[float] = None
    impuestos: Optional[float] = None
    total: Optional[float] = None
    notas: Optional[str] = None

class DistribucionItem(BaseModel):
    product_id: str
    cantidad: float = 0
    nuevo_precio: Optional[float] = None
    nuevo_margen: Optional[float] = None
    actualizar_stock: bool = True
    actualizar_precio: bool = False

class DistribucionCreate(BaseModel):
    sucursal_id: str
    items: List[DistribucionItem]

# Utility functions
async def get_empresa_session_duration(empresa_id: str) -> int:
    cfg = await db.configuration.find_one({"empresa_id": empresa_id})
    if cfg:
        return int(cfg.get("session_duration_minutes") or 480)
    return 480

def create_access_token(data: dict, expires_delta: Optional[timedelta] = None):
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.now(timezone.utc) + expires_delta
    else:
        expire = datetime.now(timezone.utc) + timedelta(minutes=15)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt

async def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security)):
    try:
        payload = jwt.decode(credentials.credentials, SECRET_KEY, algorithms=[ALGORITHM])
        user_id: str = payload.get("sub")
        empresa_id: str = payload.get("empresa_id")
        active_branch_id: Optional[str] = payload.get("active_branch_id")
        if user_id is None or empresa_id is None:
            raise HTTPException(status_code=401, detail="Invalid authentication credentials")

        user_doc = await db.users.find_one({"id": user_id, "empresa_id": empresa_id})
        if user_doc is None:
            raise HTTPException(status_code=401, detail="User not found")

        user = User(**user_doc)
        if active_branch_id:
            # Admin puede usar cualquier sucursal de su empresa; otros usuarios solo las asignadas
            if user.rol == UserRole.ADMIN or active_branch_id in user.branch_ids:
                user = user.copy(update={"active_branch_id": active_branch_id})
        return user
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Invalid authentication credentials")

def require_role(required_roles: List[UserRole]):
    def role_checker(user: User = Depends(get_current_user)):
        if user.rol not in required_roles:
            raise HTTPException(status_code=403, detail="Insufficient permissions")
        return user
    return role_checker

def require_modulo(modulo_id: str):
    """Exige rol admin y que el módulo esté activo para la empresa (defensa en profundidad:
    el frontend ya oculta la navegación, pero esto evita que alguien le pegue directo a la API)."""
    async def checker(user: User = Depends(require_role([UserRole.ADMIN]))):
        suscripcion = await db.suscripciones.find_one({"empresa_id": user.empresa_id})
        plan_tier = (suscripcion or {}).get("plan_tier", "profesional")
        modules_extra = (suscripcion or {}).get("modules_extra", [])
        modules_removidos = (suscripcion or {}).get("modules_removidos", [])
        activos = calcular_modules_activos(plan_tier, modules_extra, modules_removidos)
        if modulo_id not in activos:
            raise HTTPException(status_code=403, detail="Este módulo no está habilitado para tu cuenta")
        return user
    return checker

# ─────────────────────────────────────────────
# AUDITORÍA (logs del sistema) — multitenant: todo registro y consulta lleva empresa_id
# ─────────────────────────────────────────────
LOG_TIPO_MOV_PRECIO = "movimiento_precio"
LOG_TIPOS = {LOG_TIPO_MOV_PRECIO: "Movimiento de precio"}
AUDIT_CAMPOS_PRECIO = ("precio", "costo", "precio_por_peso")

AUDIT_PANTALLAS = {
    "productos": "Productos",
    "sucursales": "Sucursales (productos de sucursal)",
    "alertas_stock": "Alertas de stock",
    "compras": "Compras",
    "transferencias": "Transferencias",
    "nuevo_producto": "Nuevo producto",
    "pedidosya": "PedidosYa (catálogo)",
}
AUDIT_ACCIONES = {
    "alta": "Alta",
    "edicion_individual": "Edición individual",
    "edicion_masiva": "Edición masiva",
    "edicion_en_linea": "Edición en línea",
    "importacion": "Importación de archivo",
    "alta_sucursal": "Alta de sucursal (copia de precios)",
    "compra": "Registro de compra",
    "distribucion_compra": "Distribución de compra",
    "transferencia": "Transferencia entre sucursales",
    "edicion_precios_alta": "Carga de precios por sucursal",
}


def _audit_origen(request: Request, pantalla: str, accion: str) -> dict:
    """Origen del cambio. El frontend puede indicar pantalla/acción/lote con headers X-Pantalla, X-Accion y X-Lote-Id;
    si no vienen se usan los valores por defecto del endpoint."""
    h = request.headers if request is not None else {}
    p = (h.get("x-pantalla") or "").strip()[:60] or pantalla
    a = (h.get("x-accion") or "").strip()[:60] or accion
    lote = (h.get("x-lote-id") or "").strip()[:64] or str(uuid.uuid4())
    return {
        "pantalla": AUDIT_PANTALLAS.get(p, p),
        "accion": AUDIT_ACCIONES.get(a, a),
        "lote_id": lote,
    }


def _audit_cambios(producto_id: str, sucursal_id: Optional[str], antes: Optional[dict], despues: dict) -> list:
    """Compara campos de precio. `antes` None = registro nuevo. Omite los campos sin cambio."""
    out = []
    for campo in AUDIT_CAMPOS_PRECIO:
        if campo not in despues:
            continue
        nuevo = despues[campo]
        previo = (antes or {}).get(campo)
        if nuevo is None and previo is None:
            continue
        if previo is not None and nuevo is not None and abs(float(previo) - float(nuevo)) < 1e-9:
            continue
        out.append({
            "producto_id": producto_id,
            "sucursal_id": sucursal_id,
            "campo": campo,
            "valor_anterior": float(previo) if previo is not None else None,
            "valor_nuevo": float(nuevo) if nuevo is not None else None,
        })
    return out


async def registrar_log_precios(user: User, origen: dict, cambios: list, detalle: Optional[str] = None,
                                referencia_tipo: Optional[str] = None, referencia_id: Optional[str] = None):
    """Inserta un log por cada cambio de precio (varios productos a la vez comparten lote_id).
    Nunca interrumpe la operación principal si falla el log."""
    if not cambios:
        return
    try:
        empresa_id = user.empresa_id
        pids = list({c["producto_id"] for c in cambios if c.get("producto_id")})
        bids = list({c["sucursal_id"] for c in cambios if c.get("sucursal_id")} | ({user.active_branch_id} if user.active_branch_id else set()))
        prods = {p["id"]: p for p in await db.products.find(
            {"id": {"$in": pids}, "empresa_id": empresa_id}, {"id": 1, "nombre": 1, "codigo_barras": 1, "sku": 1}
        ).to_list(None)} if pids else {}
        branches = {b["id"]: b.get("nombre", "") for b in await db.branches.find(
            {"id": {"$in": bids}, "empresa_id": empresa_id}, {"id": 1, "nombre": 1}
        ).to_list(None)} if bids else {}
        now = datetime.now(timezone.utc)
        docs = []
        for c in cambios:
            p = prods.get(c["producto_id"], {})
            sid = c.get("sucursal_id")
            docs.append({
                "id": str(uuid.uuid4()),
                "empresa_id": empresa_id,
                "tipo": LOG_TIPO_MOV_PRECIO,
                "fecha": now,
                "usuario_id": user.id,
                "usuario_nombre": user.nombre,
                "usuario_email": user.email,
                "sucursal_id": sid,
                "sucursal_nombre": branches.get(sid, "") if sid else "Global (catálogo)",
                "sucursal_sesion_id": user.active_branch_id,
                "sucursal_sesion_nombre": branches.get(user.active_branch_id, "") if user.active_branch_id else "",
                "producto_id": c["producto_id"],
                "producto_nombre": c.get("producto_nombre") or p.get("nombre", ""),
                "codigo_barras": c.get("codigo_barras") or p.get("codigo_barras"),
                "sku": c.get("sku") or p.get("sku"),
                "campo": c["campo"],
                "valor_anterior": c.get("valor_anterior"),
                "valor_nuevo": c.get("valor_nuevo"),
                "pantalla": origen["pantalla"],
                "accion": origen["accion"],
                "lote_id": origen["lote_id"],
                "detalle": detalle,
                "referencia_tipo": referencia_tipo,
                "referencia_id": referencia_id,
            })
        for i in range(0, len(docs), 1000):
            await db.audit_logs.insert_many(docs[i:i + 1000])
    except Exception as e:
        logger.error(f"No se pudo registrar el log de auditoría de precios: {e}")


@api_router.get("/audit-logs/tipos")
async def get_audit_log_tipos(user: User = Depends(require_role([UserRole.ADMIN]))):
    return [{"id": k, "nombre": v} for k, v in LOG_TIPOS.items()]


@api_router.get("/audit-logs")
async def get_audit_logs(
    tipo: Optional[str] = Query(None),
    search: Optional[str] = Query(None, description="Búsqueda multi-campo (usuario, producto, código, sucursal, pantalla, acción)"),
    fecha_desde: Optional[datetime] = Query(None),
    fecha_hasta: Optional[datetime] = Query(None),
    page: int = Query(1, ge=1),
    per_page: int = Query(50, ge=1, le=200),
    user: User = Depends(require_role([UserRole.ADMIN]))
):
    query: dict = {"empresa_id": user.empresa_id}  # siempre acotado al tenant
    if tipo:
        query["tipo"] = tipo
    if fecha_desde or fecha_hasta:
        query["fecha"] = {}
        if fecha_desde:
            query["fecha"]["$gte"] = fecha_desde
        if fecha_hasta:
            query["fecha"]["$lt"] = fecha_hasta
    if search and search.strip():
        # Cada palabra debe aparecer en alguno de los campos (AND entre palabras, OR entre campos)
        campos = ["usuario_nombre", "usuario_email", "producto_nombre", "codigo_barras", "sku",
                  "sucursal_nombre", "sucursal_sesion_nombre", "pantalla", "accion", "campo", "lote_id", "detalle"]
        ands = []
        for term in search.split()[:8]:
            rx = {"$regex": re.escape(term), "$options": "i"}
            ands.append({"$or": [{c: rx} for c in campos]})
        query["$and"] = ands
    total = await db.audit_logs.count_documents(query)
    items = await db.audit_logs.find(query, {"_id": 0}).sort("fecha", -1) \
        .skip((page - 1) * per_page).limit(per_page).to_list(per_page)
    return {
        "items": items,
        "total": total,
        "page": page,
        "per_page": per_page,
        "total_pages": max(1, -(-total // per_page)),
    }


# Branch routes
@api_router.post("/branches", response_model=Branch)
async def create_branch(branch_data: BranchCreate, request: Request, user: User = Depends(require_role([UserRole.ADMIN]))):
    empresa = await db.empresas.find_one({"id": user.empresa_id})
    suscripcion_doc = await db.suscripciones.find_one({"empresa_id": user.empresa_id})
    plan = (suscripcion_doc or {}).get("plan_tier") or (empresa or {}).get("plan", "emprendedor")
    suc_extra = int((suscripcion_doc or {}).get("sucursales_extra", 0))
    limite_base = {"empresarial": 3, "profesional": 1, "emprendedor": 1}.get(plan, 1)
    limite_sucursales = limite_base + (suc_extra if plan == "empresarial" else 0)
    count = await db.branches.count_documents({"empresa_id": user.empresa_id, "activo": True})
    if count >= limite_sucursales:
        raise HTTPException(status_code=400, detail=f"Tu plan permite hasta {limite_sucursales} sucursal(es). Actualizá tu plan para agregar más.")
    branch = Branch(**branch_data.dict(), empresa_id=user.empresa_id)
    await db.branches.insert_one(branch.dict())

    # Build a price/margin reference map from the first existing branch (if any)
    first_branch = await db.branches.find_one(
        {"empresa_id": user.empresa_id, "id": {"$ne": branch.id}},
        sort=[("created_at", 1)]
    )
    ref_map: dict = {}
    if first_branch:
        ref_bps = await db.branch_products.find(
            {"branch_id": first_branch["id"], "empresa_id": user.empresa_id}
        ).to_list(10000)
        ref_map = {bp["product_id"]: bp for bp in ref_bps}

    # Auto-sync: create branch_products for all existing active products of this empresa
    products = await db.products.find({"empresa_id": user.empresa_id, "activo": True}).to_list(10000)
    audit_origen = _audit_origen(request, "sucursales", "alta_sucursal")
    audit_cambios = []
    for product in products:
        existing = await db.branch_products.find_one({
            "product_id": product["id"],
            "branch_id": branch.id,
            "empresa_id": user.empresa_id
        })
        if not existing:
            ref = ref_map.get(product["id"])
            base_precio = ref["precio"] if ref else product["precio"]
            base_precio_por_peso = ref.get("precio_por_peso") if ref else product.get("precio_por_peso")
            base_costo = ref.get("costo") if ref else None
            ajuste = branch_data.margen_ajuste
            if ajuste is not None and ajuste != 0:
                factor = 1 + ajuste / 100
                base_precio = round(base_precio * factor, 2)
                if base_precio_por_peso:
                    base_precio_por_peso = round(base_precio_por_peso * factor, 2)
            nuevo_margen = (
                round((base_precio - base_costo) / base_costo * 100, 2)
                if base_costo and base_costo > 0 else (ref.get("margen") if ref else None)
            )
            bp = BranchProduct(
                empresa_id=user.empresa_id,
                product_id=product["id"],
                branch_id=branch.id,
                precio=base_precio,
                precio_por_peso=base_precio_por_peso,
                stock=product.get("stock", 0),
                stock_minimo=product.get("stock_minimo", 10),
                margen=nuevo_margen,
                costo=base_costo,
                # La ubicación física es propia de cada local: se parte de la ubicación
                # por defecto del producto, nunca de la de otra sucursal.
                ubicacion=product.get("ubicacion"),
            )
            await db.branch_products.insert_one(bp.dict())
            audit_cambios += _audit_cambios(product["id"], branch.id, None, bp.dict())
    await registrar_log_precios(user, audit_origen, audit_cambios, detalle=f"Alta de sucursal {branch.nombre}")
    del products, ref_map, audit_cambios
    _trim_memory()
    return branch

@api_router.get("/branches", response_model=List[Branch])
async def get_branches(user: User = Depends(get_current_user)):
    branches = await db.branches.find({"empresa_id": user.empresa_id, "activo": True}).to_list(1000)
    return [Branch(**branch) for branch in branches]

@api_router.get("/branches/{branch_id}/products/export")
async def export_branch_products(
    branch_id: str,
    format: str = Query("csv"),
    user: User = Depends(require_role([UserRole.ADMIN]))
):
    if format not in ("csv", "xlsx"):
        format = "csv"
    branch = await db.branches.find_one({"id": branch_id, "empresa_id": user.empresa_id})
    if not branch:
        raise HTTPException(status_code=404, detail="Branch not found")

    products = await db.products.find({"empresa_id": user.empresa_id, "activo": True}).to_list(10000)
    categories = await db.categories.find({"empresa_id": user.empresa_id}).to_list(1000)
    cat_map = {c["id"]: c["nombre"] for c in categories}

    rows = []
    for product in products:
        bp = await db.branch_products.find_one({
            "product_id": product.get("id"),
            "branch_id": branch_id,
            "empresa_id": user.empresa_id
        })
        rows.append({
            "nombre": product.get("nombre"),
            "codigo_barras": product.get("codigo_barras", ""),
            "sku": product.get("sku", ""),
            "tipo": product.get("tipo"),
            "categoria": cat_map.get(product.get("categoria_id"), ""),
            "precio_global": product.get("precio"),
            "stock_global": product.get("stock", 0),
            "precio_sucursal": bp.get("precio") if bp else "",
            "precio_por_peso_sucursal": bp.get("precio_por_peso") if bp else "",
            "stock_sucursal": bp.get("stock") if bp else "",
            "stock_minimo_sucursal": bp.get("stock_minimo") if bp else "",
        })

    branch_nombre = branch.get("nombre", branch_id).replace(" ", "_")
    return _rows_to_export_response(rows, f"productos_{branch_nombre}", format, sheet_name="Productos")

@api_router.get("/branches/{branch_id}/products")
async def get_branch_products_admin(
    branch_id: str,
    page: int = Query(1, ge=1),
    per_page: int = Query(50, ge=1, le=10000),
    search: Optional[str] = Query(None),
    category_id: Optional[str] = Query(None),
    kind: Optional[str] = Query(None),
    activo_sucursal: Optional[bool] = Query(None),
    all: bool = Query(False),
    user: User = Depends(get_current_user)
):
    if user.rol not in [UserRole.ADMIN, UserRole.SUPERVISOR]:
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    branch = await db.branches.find_one({"id": branch_id, "empresa_id": user.empresa_id})
    if not branch:
        raise HTTPException(status_code=404, detail="Branch not found")
    query = {"empresa_id": user.empresa_id, "activo": True}
    if search:
        query["$or"] = _product_search_or(search)
    if category_id:
        query["categoria_id"] = category_id
    if kind:
        query["kind"] = kind
    if activo_sucursal is not None:
        bp_query = {"branch_id": branch_id, "empresa_id": user.empresa_id, "activo": activo_sucursal}
        filtered_bps = await db.branch_products.find(bp_query, {"product_id": 1}).to_list(None)
        filtered_ids = [bp["product_id"] for bp in filtered_bps]
        if activo_sucursal:
            # activo=True: products with explicit activo=True entry (exclude those with activo=False)
            inactive_bps = await db.branch_products.find(
                {"branch_id": branch_id, "empresa_id": user.empresa_id, "activo": False}, {"product_id": 1}
            ).to_list(None)
            inactive_ids = {bp["product_id"] for bp in inactive_bps}
            query["id"] = {"$nin": list(inactive_ids)}
        else:
            query["id"] = {"$in": filtered_ids}
    total = await db.products.count_documents(query)
    if all:
        products = await db.products.find(query).to_list(None)
    else:
        skip = (page - 1) * per_page
        products = await db.products.find(query).skip(skip).limit(per_page).to_list(per_page)
    product_ids = [p.get("id") for p in products]
    bps = await db.branch_products.find({
        "product_id": {"$in": product_ids},
        "branch_id": branch_id,
        "empresa_id": user.empresa_id
    }).to_list(None)
    bp_map = {bp["product_id"]: bp for bp in bps}
    result = []
    for product in products:
        bp = bp_map.get(product.get("id"))
        result.append({
            "product_id": product.get("id"),
            "nombre": product.get("nombre"),
            "codigo_barras": product.get("codigo_barras"),
            "sku": product.get("sku"),
            "tipo": product.get("tipo"),
            "categoria_id": product.get("categoria_id"),
            "precio_global": product.get("precio"),
            "stock_global": product.get("stock", 0),
            "branch_product_id": bp.get("id") if bp else None,
            "precio_sucursal": bp.get("precio") if bp else None,
            "precio_por_peso_sucursal": bp.get("precio_por_peso") if bp else None,
            "stock_sucursal": bp.get("stock") if bp else None,
            "stock_minimo_sucursal": bp.get("stock_minimo") if bp else None,
            "margen_sucursal": bp.get("margen") if bp else None,
            "costo_sucursal": bp.get("costo") if bp else None,
            "activo_sucursal": bp.get("activo", True) if bp else True,
            "imagen_pedidosya": product.get("imagen_pedidosya"),
            "activo_pedidosya": bp.get("activo_pedidosya") if bp else None,
            "ubicacion_global": product.get("ubicacion"),
            "ubicacion_sucursal": bp.get("ubicacion") if bp else None,
        })
    return {
        "items": result,
        "total": total,
        "page": page,
        "per_page": len(result) if all else per_page,
        "total_pages": 1 if all else max(1, -(-total // per_page))
    }

@api_router.get("/branches/{branch_id}/product/{product_id}")
async def get_branch_product_single(branch_id: str, product_id: str, user: User = Depends(get_current_user)):
    """Datos de un producto en una sucursal puntual (precio/costo/margen/stock propios o globales)."""
    if user.rol not in [UserRole.ADMIN, UserRole.SUPERVISOR]:
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    product = await db.products.find_one({"id": product_id, "empresa_id": user.empresa_id})
    if not product:
        raise HTTPException(status_code=404, detail="Producto no encontrado")
    bp = await db.branch_products.find_one({
        "product_id": product_id, "branch_id": branch_id, "empresa_id": user.empresa_id
    })
    return {
        "product_id": product_id,
        "nombre": product.get("nombre"),
        "codigo_barras": product.get("codigo_barras"),
        "sku": product.get("sku"),
        "precio_global": product.get("precio"),
        "stock_global": product.get("stock", 0),
        "branch_product_id": bp.get("id") if bp else None,
        "precio_sucursal": bp.get("precio") if bp else None,
        "precio_por_peso_sucursal": bp.get("precio_por_peso") if bp else None,
        "stock_sucursal": bp.get("stock") if bp else None,
        "stock_minimo_sucursal": bp.get("stock_minimo") if bp else None,
        "margen_sucursal": bp.get("margen") if bp else None,
        "costo_sucursal": bp.get("costo") if bp else None,
        "activo_sucursal": bp.get("activo", True) if bp else True,
        "ubicacion_global": product.get("ubicacion"),
        "ubicacion_sucursal": bp.get("ubicacion") if bp else None,
    }

@api_router.get("/branches/{branch_id}", response_model=Branch)
async def get_branch(branch_id: str, user: User = Depends(get_current_user)):
    branch = await db.branches.find_one({"id": branch_id, "empresa_id": user.empresa_id})
    if not branch:
        raise HTTPException(status_code=404, detail="Branch not found")
    return Branch(**branch)

@api_router.put("/branches/{branch_id}", response_model=Branch)
async def update_branch(branch_id: str, branch_data: BranchUpdate, user: User = Depends(require_role([UserRole.ADMIN]))):
    branch = await db.branches.find_one({"id": branch_id, "empresa_id": user.empresa_id})
    if not branch:
        raise HTTPException(status_code=404, detail="Branch not found")
    update_data = {k: v for k, v in branch_data.dict().items() if v is not None}
    if update_data:
        await db.branches.update_one({"id": branch_id, "empresa_id": user.empresa_id}, {"$set": update_data})
    updated = await db.branches.find_one({"id": branch_id, "empresa_id": user.empresa_id})
    return Branch(**updated)

@api_router.delete("/branches/{branch_id}", status_code=204)
async def delete_branch(branch_id: str, user: User = Depends(require_role([UserRole.ADMIN]))):
    branch = await db.branches.find_one({"id": branch_id, "empresa_id": user.empresa_id})
    if not branch:
        raise HTTPException(status_code=404, detail="Sucursal no encontrada")

    # Collect session ids to cascade-delete movements
    session_ids = [s["id"] async for s in db.cash_sessions.find(
        {"branch_id": branch_id, "empresa_id": user.empresa_id}, {"id": 1}
    )]

    if session_ids:
        await db.cash_movements.delete_many({"session_id": {"$in": session_ids}})
    await db.cash_sessions.delete_many({"branch_id": branch_id, "empresa_id": user.empresa_id})
    await db.branch_products.delete_many({"branch_id": branch_id, "empresa_id": user.empresa_id})
    await db.users.update_many(
        {"empresa_id": user.empresa_id},
        {"$pull": {"branch_ids": branch_id}}
    )
    await db.users.update_many(
        {"branch_id": branch_id, "empresa_id": user.empresa_id},
        {"$unset": {"branch_id": ""}}
    )
    await db.branch_locations.delete_many({"branch_id": branch_id, "empresa_id": user.empresa_id})
    await db.branches.delete_one({"id": branch_id, "empresa_id": user.empresa_id})

# Branch Locations routes (ABM de ubicaciones físicas: casilleros, estantes, gabetas, etc.)
@api_router.get("/branches/{branch_id}/locations", response_model=List[BranchLocation])
async def get_branch_locations(
    branch_id: str,
    search: Optional[str] = Query(None),
    user: User = Depends(get_current_user)
):
    if user.rol not in [UserRole.ADMIN, UserRole.SUPERVISOR]:
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    branch = await db.branches.find_one({"id": branch_id, "empresa_id": user.empresa_id})
    if not branch:
        raise HTTPException(status_code=404, detail="Sucursal no encontrada")
    query = {"branch_id": branch_id, "empresa_id": user.empresa_id}
    if search:
        term = re.escape(search.strip())
        query["$or"] = [
            {"codigo": {"$regex": term, "$options": "i"}},
            {"descripcion": {"$regex": term, "$options": "i"}},
            {"etiquetas": {"$regex": term, "$options": "i"}},
        ]
    locations = await db.branch_locations.find(query).sort("codigo", 1).to_list(10000)
    return [BranchLocation(**loc) for loc in locations]

@api_router.post("/branches/{branch_id}/locations", response_model=BranchLocation)
async def create_branch_location(
    branch_id: str,
    data: BranchLocationCreate,
    user: User = Depends(require_role([UserRole.ADMIN]))
):
    branch = await db.branches.find_one({"id": branch_id, "empresa_id": user.empresa_id})
    if not branch:
        raise HTTPException(status_code=404, detail="Sucursal no encontrada")
    codigo = data.codigo.strip()
    if not codigo:
        raise HTTPException(status_code=400, detail="El código de ubicación es obligatorio")
    existing = await db.branch_locations.find_one({
        "branch_id": branch_id, "empresa_id": user.empresa_id,
        "codigo": {"$regex": f"^{re.escape(codigo)}$", "$options": "i"}
    })
    if existing:
        raise HTTPException(status_code=400, detail="Ya existe una ubicación con ese código en esta sucursal")
    location = BranchLocation(
        empresa_id=user.empresa_id,
        branch_id=branch_id,
        codigo=codigo,
        descripcion=(data.descripcion or "").strip() or None,
        etiquetas=[t.strip() for t in (data.etiquetas or []) if t.strip()],
    )
    await db.branch_locations.insert_one(location.dict())
    return location

@api_router.put("/branch-locations/{location_id}", response_model=BranchLocation)
async def update_branch_location(
    location_id: str,
    data: BranchLocationUpdate,
    user: User = Depends(require_role([UserRole.ADMIN]))
):
    existing = await db.branch_locations.find_one({"id": location_id, "empresa_id": user.empresa_id})
    if not existing:
        raise HTTPException(status_code=404, detail="Ubicación no encontrada")
    update_data = {}
    if data.codigo is not None:
        codigo = data.codigo.strip()
        if not codigo:
            raise HTTPException(status_code=400, detail="El código de ubicación es obligatorio")
        dup = await db.branch_locations.find_one({
            "branch_id": existing["branch_id"], "empresa_id": user.empresa_id,
            "codigo": {"$regex": f"^{re.escape(codigo)}$", "$options": "i"},
            "id": {"$ne": location_id}
        })
        if dup:
            raise HTTPException(status_code=400, detail="Ya existe una ubicación con ese código en esta sucursal")
        update_data["codigo"] = codigo
    if data.descripcion is not None:
        update_data["descripcion"] = data.descripcion.strip() or None
    if data.etiquetas is not None:
        update_data["etiquetas"] = [t.strip() for t in data.etiquetas if t.strip()]
    if update_data:
        await db.branch_locations.update_one({"id": location_id, "empresa_id": user.empresa_id}, {"$set": update_data})
    updated = await db.branch_locations.find_one({"id": location_id, "empresa_id": user.empresa_id})
    return BranchLocation(**updated)

@api_router.delete("/branch-locations/{location_id}")
async def delete_branch_location(location_id: str, user: User = Depends(require_role([UserRole.ADMIN]))):
    existing = await db.branch_locations.find_one({"id": location_id, "empresa_id": user.empresa_id})
    if not existing:
        raise HTTPException(status_code=404, detail="Ubicación no encontrada")
    await db.branch_locations.delete_one({"id": location_id, "empresa_id": user.empresa_id})
    return {"message": "Ubicación eliminada"}

@api_router.post("/branches/{branch_id}/locations/copy-from", response_model=List[BranchLocation])
async def copy_branch_locations(
    branch_id: str,
    data: BranchLocationCopyRequest,
    user: User = Depends(require_role([UserRole.ADMIN]))
):
    branch = await db.branches.find_one({"id": branch_id, "empresa_id": user.empresa_id})
    if not branch:
        raise HTTPException(status_code=404, detail="Sucursal no encontrada")
    source = await db.branches.find_one({"id": data.source_branch_id, "empresa_id": user.empresa_id})
    if not source:
        raise HTTPException(status_code=404, detail="Sucursal de origen no encontrada")
    if data.source_branch_id == branch_id:
        raise HTTPException(status_code=400, detail="Elegí una sucursal de origen distinta")
    source_locations = await db.branch_locations.find({
        "branch_id": data.source_branch_id, "empresa_id": user.empresa_id
    }).to_list(10000)
    await db.branch_locations.delete_many({"branch_id": branch_id, "empresa_id": user.empresa_id})
    new_locations = [
        BranchLocation(
            empresa_id=user.empresa_id,
            branch_id=branch_id,
            codigo=loc["codigo"],
            descripcion=loc.get("descripcion"),
            etiquetas=loc.get("etiquetas", []),
        )
        for loc in source_locations
    ]
    if new_locations:
        await db.branch_locations.insert_many([loc.dict() for loc in new_locations])
    return sorted(new_locations, key=lambda l: l.codigo.lower())

# Cash Session routes
@api_router.post("/cash-sessions", response_model=CashSession)
async def open_cash_session(session_data: CashSessionCreate, user: User = Depends(get_current_user)):
    if not user.branch_ids:
        raise HTTPException(status_code=400, detail="El usuario debe estar asignado a una sucursal")

    session_branch_id = session_data.branch_id
    if not session_branch_id:
        if len(user.branch_ids) == 1:
            session_branch_id = user.branch_ids[0]
        else:
            raise HTTPException(status_code=400, detail="Debe seleccionar una sucursal para abrir la caja")
    elif session_branch_id not in user.branch_ids:
        raise HTTPException(status_code=403, detail="No tiene acceso a esa sucursal")

    # Check if there's already an open session for this user in this branch
    existing_session = await db.cash_sessions.find_one({
        "user_id": user.id,
        "empresa_id": user.empresa_id,
        "branch_id": session_branch_id,
        "status": CashSessionStatus.ABIERTA
    })
    if existing_session:
        raise HTTPException(status_code=400, detail="Ya hay una caja abierta en esta sucursal")

    # Create new session
    session = CashSession(
        empresa_id=user.empresa_id,
        branch_id=session_branch_id,
        user_id=user.id,
        monto_inicial=session_data.monto_inicial,
        observaciones=session_data.observaciones
    )

    await db.cash_sessions.insert_one(session.dict())

    # Create opening movement
    movement = CashMovement(
        empresa_id=user.empresa_id,
        session_id=session.id,
        tipo=MovementType.APERTURA,
        monto=session_data.monto_inicial,
        descripcion=f"Apertura de caja - {session_data.observaciones or ''}"
    )
    await db.cash_movements.insert_one(movement.dict())

    return session

@api_router.put("/cash-sessions/{session_id}/close", response_model=CashSession)
async def close_cash_session(session_id: str, close_data: CashSessionClose, user: User = Depends(get_current_user)):
    query = {"id": session_id, "empresa_id": user.empresa_id}
    if user.rol != UserRole.ADMIN:
        query["user_id"] = user.id
    session = await db.cash_sessions.find_one(query)
    if not session:
        raise HTTPException(status_code=404, detail="Sesión de caja no encontrada")

    if session["status"] == CashSessionStatus.CERRADA:
        raise HTTPException(status_code=400, detail="La sesión ya está cerrada")

    # Calculate expected amount
    monto_esperado = session["monto_inicial"] + session["monto_ventas"] - session["monto_retiros"]
    diferencia = close_data.monto_final - monto_esperado

    # Update session
    update_data = {
        "monto_final": close_data.monto_final,
        "monto_esperado": monto_esperado,
        "diferencia": diferencia,
        "status": CashSessionStatus.CERRADA,
        "fecha_cierre": datetime.now(timezone.utc),
        "observaciones": close_data.observaciones
    }

    await db.cash_sessions.update_one({"id": session_id, "empresa_id": user.empresa_id}, {"$set": update_data})

    # Create closing movement
    movement = CashMovement(
        empresa_id=user.empresa_id,
        session_id=session_id,
        tipo=MovementType.CIERRE,
        monto=close_data.monto_final,
        descripcion=f"Cierre de caja - {close_data.observaciones or ''}"
    )
    await db.cash_movements.insert_one(movement.dict())

    updated_session = await db.cash_sessions.find_one({"id": session_id, "empresa_id": user.empresa_id})
    return CashSession(**updated_session)

@api_router.get("/cash-sessions/current", response_model=Optional[CashSession])
async def get_current_cash_session(user: User = Depends(get_current_user)):
    if not user.branch_id:
        return None
    session = await db.cash_sessions.find_one({
        "user_id": user.id,
        "empresa_id": user.empresa_id,
        "branch_id": user.branch_id,
        "status": CashSessionStatus.ABIERTA
    })
    return CashSession(**session) if session else None

@api_router.get("/cash-sessions", response_model=List[CashSession])
async def get_cash_sessions(user: User = Depends(get_current_user)):
    if user.rol == UserRole.CAJERO:
        sessions = await db.cash_sessions.find({"user_id": user.id, "empresa_id": user.empresa_id}).sort("fecha_apertura", -1).to_list(100)
    else:
        query = {"empresa_id": user.empresa_id}
        if user.branch_ids and user.rol != UserRole.ADMIN:
            query["branch_id"] = {"$in": user.branch_ids}
        sessions = await db.cash_sessions.find(query).sort("fecha_apertura", -1).to_list(1000)

    return [CashSession(**session) for session in sessions]

@api_router.get("/cash-sessions/history")
async def get_cash_sessions_history(
    user: User = Depends(get_current_user),
    page: int = Query(1, ge=1),
    per_page: int = Query(20, ge=1, le=100),
    branch_id: Optional[str] = Query(None),
    user_id: Optional[str] = Query(None),
):
    if user.rol == UserRole.CAJERO:
        raise HTTPException(status_code=403, detail="No tiene permisos para ver el historial")

    query = {"empresa_id": user.empresa_id}
    if user.rol != UserRole.ADMIN and user.branch_ids:
        query["branch_id"] = {"$in": user.branch_ids}
    if branch_id:
        query["branch_id"] = branch_id
    if user_id:
        query["user_id"] = user_id

    total = await db.cash_sessions.count_documents(query)
    skip = (page - 1) * per_page
    sessions = await db.cash_sessions.find(query).sort("fecha_apertura", -1).skip(skip).limit(per_page).to_list(per_page)

    user_cache: dict = {}
    branch_cache: dict = {}
    items = []

    for s in sessions:
        uid = s.get("user_id", "")
        bid = s.get("branch_id", "")

        if uid not in user_cache:
            u = await db.users.find_one({"id": uid})
            user_cache[uid] = u["nombre"] if u else "Usuario desconocido"

        if bid not in branch_cache:
            b = await db.branches.find_one({"id": bid})
            branch_cache[bid] = b["nombre"] if b else "Sucursal desconocida"

        items.append(CashSessionHistory(
            id=s["id"],
            empresa_id=s["empresa_id"],
            branch_id=bid,
            branch_nombre=branch_cache[bid],
            user_id=uid,
            user_nombre=user_cache[uid],
            monto_inicial=s.get("monto_inicial", 0),
            monto_ventas=s.get("monto_ventas", 0),
            monto_retiros=s.get("monto_retiros", 0),
            monto_final=s.get("monto_final"),
            diferencia=s.get("diferencia"),
            status=s["status"],
            fecha_apertura=s["fecha_apertura"],
            fecha_cierre=s.get("fecha_cierre"),
            observaciones=s.get("observaciones"),
        ))

    return {
        "items": [i.dict() for i in items],
        "total": total,
        "page": page,
        "per_page": per_page,
        "total_pages": max(1, -(-total // per_page)),
    }

# Auth routes
@api_router.post("/auth/otp/enviar")
async def otp_enviar(data: OTPEnviar):
    email = data.email.strip().lower()

    # Rate limiting: máx 3 códigos activos por email
    recientes = await db.email_otps.count_documents({
        "email": email,
        "expires_at": {"$gt": datetime.now(timezone.utc)},
        "usado": False,
    })
    if recientes >= 3:
        raise HTTPException(status_code=429, detail="Demasiados intentos. Esperá unos minutos.")

    codigo = str(random.randint(1000, 9999))
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=10)
    await db.email_otps.insert_one({
        "email": email,
        "codigo": codigo,
        "expires_at": expires_at,
        "usado": False,
    })

    try:
        await send_email_otp(email, codigo)
    except Exception as e:
        logging.exception("Error enviando email OTP")
        raise HTTPException(status_code=500, detail="No se pudo enviar el código. Verificá el correo e intentá de nuevo.")

    return {"ok": True, "mensaje": "Código enviado al correo"}


@api_router.post("/auth/otp/verificar")
async def otp_verificar(data: OTPVerificar):
    email = data.email.strip().lower()
    otp_doc = await db.email_otps.find_one({
        "email": email,
        "codigo": data.codigo,
        "usado": False,
        "expires_at": {"$gt": datetime.now(timezone.utc)},
    })
    if not otp_doc:
        raise HTTPException(status_code=400, detail="Código inválido o expirado")

    await db.email_otps.update_one({"_id": otp_doc["_id"]}, {"$set": {"usado": True}})

    token = jwt.encode(
        {"type": "email_otp", "email": email, "exp": datetime.now(timezone.utc) + timedelta(minutes=15)},
        SECRET_KEY,
        algorithm=ALGORITHM,
    )
    return {"ok": True, "verificacion_token": token}


@api_router.post("/auth/empresa/solicitar")
async def solicitar_cuenta(data: EmpresaSolicitud):
    try:
        await send_solicitud_notify(data.empresa_nombre, data.admin_nombre, data.admin_email, data.telefono)
    except Exception:
        logging.exception("Error enviando notificación de solicitud")
        raise HTTPException(status_code=500, detail="No se pudo enviar la solicitud. Intentá de nuevo.")
    return {"ok": True, "mensaje": "Solicitud enviada. Te contactaremos pronto."}


@api_router.post("/auth/empresa/register", response_model=Token)
async def register_empresa(data: EmpresaRegister):
    # Validar token OTP
    try:
        payload = jwt.decode(data.otp_token, SECRET_KEY, algorithms=[ALGORITHM])
        if payload.get("type") != "email_otp" or payload.get("email") != data.admin_email.strip().lower():
            raise ValueError()
    except Exception:
        raise HTTPException(status_code=400, detail="Token de verificación de correo inválido o expirado")

    # Check if admin email already exists
    existing_user = await db.users.find_one({"email": data.admin_email})
    if existing_user:
        raise HTTPException(status_code=400, detail="El email ya está registrado")

    # Create empresa
    empresa = Empresa(nombre=data.empresa_nombre, email_verificado=True)
    await db.empresas.insert_one(empresa.dict())

    # Create admin user
    hashed_password = bcrypt.hash(data.admin_password)
    user = User(
        empresa_id=empresa.id,
        nombre=data.admin_nombre,
        email=data.admin_email,
        rol=UserRole.ADMIN
    )
    user_doc = user.dict()
    user_doc['password'] = hashed_password
    await db.users.insert_one(user_doc)

    # Create default configuration for this empresa
    config = Configuration(empresa_id=empresa.id, company_name=data.empresa_nombre)
    await db.configuration.insert_one(config.dict())

    # Create trial subscription
    trial_inicio = datetime.now(timezone.utc)
    trial_fin = trial_inicio + timedelta(days=await get_trial_dias())
    dia_facturacion = min(trial_fin.day, 28)
    suscripcion = Suscripcion(
        empresa_id=empresa.id,
        plan_nombre=await get_plan_nombre_suscripcion(),
        precio=await get_precio_suscripcion(),
        status=SuscripcionStatus.TRIAL,
        fecha_inicio=trial_inicio,
        fecha_vencimiento=trial_fin,
        dia_facturacion=dia_facturacion,
        plan_tipo="mensual",
        plan_tier="empresarial",
    )
    await db.suscripciones.insert_one(suscripcion.dict())

    # Create default branch
    default_branch = Branch(
        empresa_id=empresa.id,
        nombre="Sucursal Principal",
        direccion="",
    )
    await db.branches.insert_one(default_branch.dict())

    # Create default categories
    for cat_nombre in ["General", "Alimentos", "Bebidas", "Limpieza"]:
        category = Category(empresa_id=empresa.id, nombre=cat_nombre)
        await db.categories.insert_one(category.dict())

    # Return token (auto-login)
    access_token_expires = timedelta(minutes=await get_empresa_session_duration(empresa.id))
    access_token = create_access_token(
        data={"sub": user.id, "empresa_id": empresa.id},
        expires_delta=access_token_expires
    )
    return Token(access_token=access_token, token_type="bearer", user=user)

@api_router.post("/auth/register", response_model=User)
async def register(user_data: UserCreate, current_user: User = Depends(require_role([UserRole.ADMIN]))):
    empresa = await db.empresas.find_one({"id": current_user.empresa_id})
    suscripcion_doc = await db.suscripciones.find_one({"empresa_id": current_user.empresa_id})
    plan = (suscripcion_doc or {}).get("plan_tier") or (empresa or {}).get("plan", "emprendedor")
    usr_extra_packs = int((suscripcion_doc or {}).get("usuarios_extra_packs", 0))
    limite_base = {"empresarial": 15, "profesional": 5, "emprendedor": 2}.get(plan, 2)
    limite_usuarios = limite_base + (usr_extra_packs * 5 if plan == "empresarial" else 0)
    count = await db.users.count_documents({"empresa_id": current_user.empresa_id, "activo": True})
    if count >= limite_usuarios:
        raise HTTPException(status_code=400, detail=f"Tu plan permite hasta {limite_usuarios} usuario(s). Actualizá tu plan para agregar más.")
    # Check if email already exists within this empresa
    existing_user = await db.users.find_one({"email": user_data.email, "empresa_id": current_user.empresa_id})
    if existing_user:
        raise HTTPException(status_code=400, detail="Email already registered")

    # Hash password
    hashed_password = bcrypt.hash(user_data.password)

    # Create user — empresa_id inherited from the admin creating it
    user_dict = user_data.dict()
    user_dict.pop('password')
    user = User(**user_dict, empresa_id=current_user.empresa_id)

    # Store in database (exclude computed/runtime fields)
    user_doc = user.dict(exclude={'active_branch_id', 'branch_id'})
    user_doc['password'] = hashed_password
    await db.users.insert_one(user_doc)

    return user

class PasswordResetEnviar(BaseModel):
    email: str

class PasswordResetVerificar(BaseModel):
    email: str
    codigo: str

class PasswordResetCambiar(BaseModel):
    reset_token: str
    nueva_password: str

@api_router.post("/auth/password-reset/enviar")
async def password_reset_enviar(data: PasswordResetEnviar):
    email_input = data.email.strip()
    # Búsqueda case-insensitive para no depender de cómo se guardó el email
    user_doc = await db.users.find_one({"email": {"$regex": f"^{email_input}$", "$options": "i"}})
    # Siempre responder OK para no revelar si el email existe
    if not user_doc:
        return {"ok": True, "mensaje": "Si el correo está registrado, recibirás un código"}

    # Usar el email exactamente como está guardado en la DB
    email = user_doc["email"]

    recientes = await db.password_resets.count_documents({
        "email": email,
        "expires_at": {"$gt": datetime.now(timezone.utc)},
        "usado": False,
    })
    if recientes >= 3:
        raise HTTPException(status_code=429, detail="Demasiados intentos. Esperá unos minutos.")

    codigo = str(random.randint(1000, 9999))
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=15)
    await db.password_resets.insert_one({
        "email": email,
        "codigo": codigo,
        "expires_at": expires_at,
        "usado": False,
    })

    try:
        await send_password_reset_email(email, codigo)
    except Exception as e:
        logging.exception("Error enviando email de recuperación")
        raise HTTPException(status_code=500, detail="No se pudo enviar el correo. Intentá de nuevo.")

    return {"ok": True, "mensaje": "Si el correo está registrado, recibirás un código"}


@api_router.post("/auth/password-reset/verificar")
async def password_reset_verificar(data: PasswordResetVerificar):
    email_input = data.email.strip()
    doc = await db.password_resets.find_one({
        "email": {"$regex": f"^{email_input}$", "$options": "i"},
        "codigo": data.codigo,
        "usado": False,
        "expires_at": {"$gt": datetime.now(timezone.utc)},
    })
    if not doc:
        raise HTTPException(status_code=400, detail="Código inválido o expirado")

    await db.password_resets.update_one({"_id": doc["_id"]}, {"$set": {"usado": True}})

    # Usar el email exactamente como está en el registro guardado
    email = doc["email"]
    token = jwt.encode(
        {"type": "password_reset", "email": email, "exp": datetime.now(timezone.utc) + timedelta(minutes=15)},
        SECRET_KEY,
        algorithm=ALGORITHM,
    )
    return {"ok": True, "reset_token": token}


@api_router.post("/auth/password-reset/cambiar")
async def password_reset_cambiar(data: PasswordResetCambiar):
    try:
        payload = jwt.decode(data.reset_token, SECRET_KEY, algorithms=[ALGORITHM])
        if payload.get("type") != "password_reset":
            raise ValueError()
        email = payload["email"]
    except Exception:
        raise HTTPException(status_code=400, detail="Token de recuperación inválido o expirado")

    if len(data.nueva_password) < 6:
        raise HTTPException(status_code=400, detail="La contraseña debe tener al menos 6 caracteres")

    hashed = bcrypt.hash(data.nueva_password)
    result = await db.users.update_one({"email": email}, {"$set": {"password": hashed}})
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Usuario no encontrado")

    return {"ok": True, "mensaje": "Contraseña actualizada correctamente"}


@api_router.post("/auth/login", response_model=Token)
async def login(user_data: UserLogin):
    # Find user
    user_doc = await db.users.find_one({"email": user_data.email})
    if not user_doc or not bcrypt.verify(user_data.password, user_doc['password']):
        raise HTTPException(status_code=400, detail="Incorrect email or password")

    if not user_doc.get('activo', True):
        raise HTTPException(status_code=400, detail="User account is disabled")

    # Verificar que el correo de la empresa esté verificado
    empresa_doc = await db.empresas.find_one({"id": user_doc['empresa_id']})
    if empresa_doc and not empresa_doc.get('email_verificado', True):
        raise HTTPException(status_code=403, detail="Correo no verificado. Completá el registro de tu empresa.")

    access_token_expires = timedelta(minutes=await get_empresa_session_duration(user_doc['empresa_id']))
    user = User(**user_doc)

    token_data: dict = {"sub": user_doc['id'], "empresa_id": user_doc['empresa_id']}
    # Solo auto-asignar sucursal para usuarios no-admin con exactamente una sucursal asignada
    if user.rol != UserRole.ADMIN and len(user.branch_ids) == 1:
        token_data["active_branch_id"] = user.branch_ids[0]
        user = user.copy(update={"active_branch_id": user.branch_ids[0]})

    access_token = create_access_token(data=token_data, expires_delta=access_token_expires)
    return Token(access_token=access_token, token_type="bearer", user=user)

@api_router.get("/auth/me", response_model=User)
async def get_me(user: User = Depends(get_current_user)):
    return user

class SelectBranchRequest(BaseModel):
    branch_id: str

@api_router.post("/auth/select-branch", response_model=Token)
async def select_branch(data: SelectBranchRequest, current_user: User = Depends(get_current_user)):
    if data.branch_id not in current_user.branch_ids:
        if current_user.rol == UserRole.ADMIN:
            branch = await db.branches.find_one({"id": data.branch_id, "empresa_id": current_user.empresa_id})
            if not branch:
                raise HTTPException(status_code=403, detail="Sucursal no encontrada en esta empresa")
        else:
            raise HTTPException(status_code=403, detail="No tiene acceso a esa sucursal")
    access_token_expires = timedelta(minutes=await get_empresa_session_duration(current_user.empresa_id))
    access_token = create_access_token(
        data={"sub": current_user.id, "empresa_id": current_user.empresa_id, "active_branch_id": data.branch_id},
        expires_delta=access_token_expires
    )
    updated_user = current_user.copy(update={"active_branch_id": data.branch_id})
    return Token(access_token=access_token, token_type="bearer", user=updated_user)

# Category routes
@api_router.post("/categories", response_model=Category)
async def create_category(category_data: CategoryCreate, user: User = Depends(require_role([UserRole.ADMIN]))):
    category = Category(**category_data.dict(), empresa_id=user.empresa_id)
    await db.categories.insert_one(category.dict())
    return category

@api_router.get("/categories", response_model=List[Category])
async def get_categories(user: User = Depends(get_current_user)):
    categories = await db.categories.find({"empresa_id": user.empresa_id}).to_list(1000)
    return [Category(**cat) for cat in categories]

@api_router.put("/categories/{category_id}", response_model=Category)
async def update_category(category_id: str, category_data: CategoryCreate, user: User = Depends(require_role([UserRole.ADMIN]))):
    category = await db.categories.find_one({"id": category_id, "empresa_id": user.empresa_id})
    if not category:
        raise HTTPException(status_code=404, detail="Categoría no encontrada")
    await db.categories.update_one(
        {"id": category_id},
        {"$set": {"nombre": category_data.nombre, "descripcion": category_data.descripcion, "icono": category_data.icono}}
    )
    updated = await db.categories.find_one({"id": category_id})
    return Category(**updated)

@api_router.delete("/categories/{category_id}")
async def delete_category(category_id: str, user: User = Depends(require_role([UserRole.ADMIN]))):
    category = await db.categories.find_one({"id": category_id, "empresa_id": user.empresa_id})
    if not category:
        raise HTTPException(status_code=404, detail="Categoría no encontrada")
    products_count = await db.products.count_documents({"categoria_id": category_id, "empresa_id": user.empresa_id})
    if products_count > 0:
        raise HTTPException(status_code=400, detail=f"No se puede eliminar: {products_count} producto(s) usan esta categoría")
    await db.categories.delete_one({"id": category_id})
    return {"message": "Categoría eliminada"}

# Branch Product routes
@api_router.post("/branch-products", response_model=BranchProduct)
async def create_branch_product(product_data: BranchProductCreate, request: Request, user: User = Depends(require_role([UserRole.ADMIN]))):
    target_branch_id = product_data.branch_id or user.branch_id
    if not target_branch_id:
        raise HTTPException(status_code=400, detail="branch_id requerido")
    # Verify product exists for this empresa
    product = await db.products.find_one({"id": product_data.product_id, "empresa_id": user.empresa_id})
    if not product:
        raise HTTPException(status_code=400, detail="Product not found")
    # Check if product already exists in branch
    existing = await db.branch_products.find_one({
        "product_id": product_data.product_id,
        "branch_id": target_branch_id,
        "empresa_id": user.empresa_id
    })
    if existing:
        raise HTTPException(status_code=400, detail="Product already exists in this branch")
    data = {k: v for k, v in product_data.dict().items() if k != "branch_id"}
    branch_product = BranchProduct(**data, branch_id=target_branch_id, empresa_id=user.empresa_id)
    await db.branch_products.insert_one(branch_product.dict())
    await registrar_log_precios(
        user, _audit_origen(request, "sucursales", "alta"),
        _audit_cambios(product_data.product_id, target_branch_id, None, branch_product.dict()))
    return branch_product

@api_router.put("/branch-products/{branch_product_id}", response_model=BranchProduct)
async def update_branch_product(branch_product_id: str, product_data: BranchProductUpdate, request: Request, user: User = Depends(require_role([UserRole.ADMIN]))):
    bp = await db.branch_products.find_one({"id": branch_product_id, "empresa_id": user.empresa_id})
    if not bp:
        raise HTTPException(status_code=404, detail="Branch product not found")
    update_data = {k: v for k, v in product_data.dict().items() if v is not None}
    if update_data:
        await db.branch_products.update_one({"id": branch_product_id, "empresa_id": user.empresa_id}, {"$set": update_data})
        await registrar_log_precios(
            user, _audit_origen(request, "sucursales", "edicion_individual"),
            _audit_cambios(bp["product_id"], bp["branch_id"], bp, update_data))
    updated = await db.branch_products.find_one({"id": branch_product_id, "empresa_id": user.empresa_id})
    return BranchProduct(**updated)

@api_router.post("/branch-products/bulk-deactivate")
async def bulk_deactivate_branch_products(data: BranchProductBulkDeleteRequest, user: User = Depends(require_role([UserRole.ADMIN]))):
    branch_id = data.branch_id
    if not branch_id:
        return {"updated": 0}

    if data.delete_all:
        query = {"empresa_id": user.empresa_id}
        if data.search:
            matching = await db.products.find(
                {"empresa_id": user.empresa_id, "$or": _product_search_or(data.search)},
                {"id": 1}
            ).to_list(None)
            product_ids = [p["id"] for p in matching]
        else:
            all_products = await db.products.find({"empresa_id": user.empresa_id}, {"id": 1}).to_list(None)
            product_ids = [p["id"] for p in all_products]
    else:
        product_ids = data.ids or []

    if not product_ids:
        return {"updated": 0}

    existing_bps = await db.branch_products.find(
        {"product_id": {"$in": product_ids}, "branch_id": branch_id, "empresa_id": user.empresa_id}
    ).to_list(None)
    existing_map = {bp["product_id"]: bp for bp in existing_bps}

    updated = 0
    for pid in product_ids:
        if pid in existing_map:
            await db.branch_products.update_one(
                {"id": existing_map[pid]["id"]},
                {"$set": {"activo": False}}
            )
            updated += 1
        else:
            global_product = await db.products.find_one({"id": pid, "empresa_id": user.empresa_id})
            if global_product:
                bp = BranchProduct(
                    product_id=pid,
                    branch_id=branch_id,
                    empresa_id=user.empresa_id,
                    precio=global_product.get("precio", 0),
                    stock=global_product.get("stock", 0),
                    stock_minimo=global_product.get("stock_minimo", 10),
                    activo=False
                )
                await db.branch_products.insert_one(bp.dict())
                updated += 1

    return {"updated": updated}

@api_router.delete("/branch-products/bulk")
async def bulk_delete_branch_products(data: BranchProductBulkDeleteRequest, user: User = Depends(require_role([UserRole.ADMIN]))):
    if data.delete_all and data.branch_id:
        query = {"branch_id": data.branch_id, "empresa_id": user.empresa_id}
        if data.search:
            matching_products = await db.products.find(
                {"empresa_id": user.empresa_id, "$or": _product_search_or(data.search)},
                {"id": 1}
            ).to_list(None)
            matching_product_ids = [p["id"] for p in matching_products]
            query["product_id"] = {"$in": matching_product_ids}
        result = await db.branch_products.delete_many(query)
        return {"deleted": result.deleted_count}
    ids = data.ids or []
    if not ids:
        return {"deleted": 0}
    result = await db.branch_products.delete_many({"id": {"$in": ids}, "empresa_id": user.empresa_id})
    return {"deleted": result.deleted_count}

@api_router.delete("/branch-products/{branch_product_id}")
async def delete_branch_product(branch_product_id: str, user: User = Depends(require_role([UserRole.ADMIN]))):
    bp = await db.branch_products.find_one({"id": branch_product_id, "empresa_id": user.empresa_id})
    if not bp:
        raise HTTPException(status_code=404, detail="Branch product not found")
    await db.branch_products.delete_one({"id": branch_product_id, "empresa_id": user.empresa_id})
    return {"message": "Producto eliminado de la sucursal"}

@api_router.get("/branch-products")
async def get_branch_products(
    page: int = Query(1, ge=1),
    per_page: int = Query(50, ge=1, le=10000),
    search: Optional[str] = Query(None),
    user: User = Depends(get_current_user)
):
    if not user.branch_id:
        raise HTTPException(status_code=400, detail="El usuario debe estar asignado a una sucursal")

    base_pipeline = [
        {"$match": {"branch_id": user.branch_id, "empresa_id": user.empresa_id, "activo": True}},
        {"$lookup": {"from": "products", "localField": "product_id", "foreignField": "id", "as": "product"}},
        {"$unwind": "$product"},
        {"$project": {
            "_id": 0, "id": 1, "product_id": 1, "branch_id": 1, "empresa_id": 1,
            "precio": 1, "precio_por_peso": 1, "stock": 1, "stock_minimo": 1, "activo": 1,
            "activo_pedidosya": 1, "ubicacion": 1,
            "nombre": "$product.nombre", "codigo_barras": "$product.codigo_barras", "sku": "$product.sku",
            "tipo": "$product.tipo", "categoria_id": "$product.categoria_id",
            "control_stock": "$product.control_stock",
            "imagen_pedidosya": "$product.imagen_pedidosya"
        }}
    ]

    if search:
        base_pipeline.append({"$match": {"$or": _product_search_or(search)}})

    count_result = await db.branch_products.aggregate(base_pipeline + [{"$count": "total"}]).to_list(1)
    total = count_result[0]["total"] if count_result else 0

    paginated_pipeline = base_pipeline + [{"$skip": (page - 1) * per_page}, {"$limit": per_page}]
    items = await db.branch_products.aggregate(paginated_pipeline).to_list(per_page)

    return {
        "items": items,
        "total": total,
        "page": page,
        "per_page": per_page,
        "total_pages": max(1, -(-total // per_page))
    }

# Product routes
@api_router.get("/products/next-sku")
async def get_next_sku(user: User = Depends(require_role([UserRole.ADMIN]))):
    """Vista previa del próximo SKU sugerido (no consume el correlativo)."""
    return {"sku": await _peek_next_sku(user.empresa_id)}

@api_router.get("/products/sku/pending-count")
async def get_pending_sku_count(user: User = Depends(require_role([UserRole.ADMIN]))):
    """Cuántos productos activos todavía no tienen SKU asignado (para el modal de 'Utilizar SKU')."""
    count = await db.products.count_documents({
        "empresa_id": user.empresa_id,
        "activo": True,
        "$or": [{"sku": None}, {"sku": {"$exists": False}}, {"sku": ""}],
    })
    return {"count": count}

@api_router.post("/products/sku/generate-missing")
async def generate_missing_skus(user: User = Depends(require_role([UserRole.ADMIN]))):
    """Asigna SKU correlativo (prefijo configurado + número) a los productos activos que no tienen,
    respetando el orden de alta. Pensado para el modal 'Activar y generar SKUs' de Configuración."""
    pendientes = await db.products.find(
        {"empresa_id": user.empresa_id, "activo": True,
         "$or": [{"sku": None}, {"sku": {"$exists": False}}, {"sku": ""}]},
        {"id": 1},
    ).sort("created_at", 1).to_list(None)

    asignados = 0
    for p in pendientes:
        nuevo_sku = await _generate_next_sku(user.empresa_id)
        await db.products.update_one({"id": p["id"], "empresa_id": user.empresa_id}, {"$set": {"sku": nuevo_sku}})
        asignados += 1
    return {"assigned": asignados}

@api_router.post("/products", response_model=Product)
async def create_product(product_data: ProductCreate, request: Request, user: User = Depends(require_role([UserRole.ADMIN]))):
    # Verify category exists for this empresa
    category = await db.categories.find_one({"id": product_data.categoria_id, "empresa_id": user.empresa_id})
    if not category:
        raise HTTPException(status_code=400, detail="Category not found")

    # Check if barcode already exists for this empresa
    if product_data.codigo_barras:
        existing_product = await db.products.find_one({"codigo_barras": product_data.codigo_barras, "empresa_id": user.empresa_id})
        if existing_product:
            raise HTTPException(status_code=400, detail="Barcode already exists")

    # SKU: si lo manda el usuario, debe ser único; si no, se autogenera (prefijo + correlativo)
    sku = (product_data.sku or "").strip()
    if sku:
        existing_sku = await db.products.find_one({"sku": sku, "empresa_id": user.empresa_id})
        if existing_sku:
            raise HTTPException(status_code=400, detail="SKU already exists")
    else:
        cfg = await db.configuration.find_one({"empresa_id": user.empresa_id}) or {}
        sku = await _generate_next_sku(user.empresa_id) if cfg.get("sku_enabled", True) else None

    product_dict = product_data.dict()
    product_dict["sku"] = sku
    precio_costo = product_dict.pop("precio_costo", None)
    margen = round((product_dict["precio"] - precio_costo) / precio_costo * 100, 2) if precio_costo else None
    # Combos never control their own stock
    if product_dict.get("kind") == ProductKind.COMBO:
        product_dict["control_stock"] = False
    product = Product(**product_dict, empresa_id=user.empresa_id)
    _cb = product_dict.get('codigo_barras')
    _pdoc = {k: v for k, v in product.model_dump().items() if k != 'codigo_barras' and v is not None}
    if _cb:
        _pdoc['codigo_barras'] = _cb
    await db.products.insert_one(_pdoc)
    audit_origen = _audit_origen(request, "productos", "alta")
    audit_cambios = _audit_cambios(product.id, None, None, {"precio": product.precio, "precio_por_peso": product.precio_por_peso})
    # Auto-sync: create branch_products for all active branches of this empresa
    branches = await db.branches.find({"activo": True, "empresa_id": user.empresa_id}).to_list(1000)
    for branch in branches:
        existing = await db.branch_products.find_one({
            "product_id": product.id,
            "branch_id": branch["id"],
            "empresa_id": user.empresa_id
        })
        if not existing:
            bp_kwargs = dict(
                empresa_id=user.empresa_id,
                product_id=product.id,
                branch_id=branch["id"],
                precio=product.precio,
                precio_por_peso=product.precio_por_peso,
                stock=product.stock,
                stock_minimo=product.stock_minimo,
            )
            if precio_costo is not None:
                bp_kwargs["costo"] = precio_costo
            if margen is not None:
                bp_kwargs["margen"] = margen
            if product.ubicacion:
                bp_kwargs["ubicacion"] = product.ubicacion
            bp = BranchProduct(**bp_kwargs)
            await db.branch_products.insert_one(bp.dict())
            audit_cambios += _audit_cambios(product.id, branch["id"], None, bp.dict())
    await registrar_log_precios(user, audit_origen, audit_cambios)
    return product

@api_router.get("/products")
async def get_products(
    page: int = Query(1, ge=1),
    per_page: int = Query(50, ge=1, le=10000),
    search: Optional[str] = Query(None),
    category_id: Optional[str] = Query(None),
    kind: Optional[str] = Query(None),
    activo: Optional[bool] = Query(None),
    user: User = Depends(get_current_user)
):
    query = {"empresa_id": user.empresa_id}
    query["activo"] = True if activo is None else activo
    if search:
        query["$or"] = _product_search_or(search)
    if category_id:
        query["categoria_id"] = category_id
    if kind:
        query["kind"] = kind
    total = await db.products.count_documents(query)
    skip = (page - 1) * per_page
    raw = await db.products.find(query).skip(skip).limit(per_page).to_list(per_page)
    result = []
    for p in raw:
        if p.get('kind') != 'combo' and p.get('control_stock') is None:
            p['control_stock'] = True
        if 'codigo_barras' in p and p['codigo_barras'] is None:
            del p['codigo_barras']
        try:
            result.append(Product(**p))
        except Exception as e:
            logger.warning(f"Skipping invalid product {p.get('id')}: {e}")
    return {
        "items": [p.dict() for p in result],
        "total": total,
        "page": page,
        "per_page": per_page,
        "total_pages": max(1, -(-total // per_page))
    }

@api_router.get("/products/export")
async def export_products(
    format: str = Query("csv"),
    user: User = Depends(require_role([UserRole.ADMIN]))
):
    if format not in ("csv", "xlsx"):
        format = "csv"
    products = await db.products.find({"empresa_id": user.empresa_id, "activo": True}).to_list(10000)
    categories = await db.categories.find({"empresa_id": user.empresa_id}).to_list(1000)
    cat_map = {c["id"]: c["nombre"] for c in categories}

    rows = []
    for p in products:
        rows.append({
            "nombre": p.get("nombre"),
            "sku": p.get("sku", ""),
            "codigo_barras": p.get("codigo_barras", ""),
            "tipo": p.get("tipo"),
            "clase": "Combo" if p.get("kind") == "combo" else "Normal",
            "precio": p.get("precio"),
            "precio_por_peso": p.get("precio_por_peso", ""),
            "categoria": cat_map.get(p.get("categoria_id"), ""),
            "stock": p.get("stock"),
            "stock_minimo": p.get("stock_minimo"),
            "activo": p.get("activo"),
        })

    return _rows_to_export_response(rows, "productos", format, sheet_name="Productos")

@api_router.get("/products/import-template")
async def get_import_template(user: User = Depends(require_role([UserRole.ADMIN]))):
    import io as _io
    import openpyxl
    from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
    from openpyxl.utils import get_column_letter
    from openpyxl.worksheet.datavalidation import DataValidation

    # Obtener categorías existentes de la empresa
    db_cats = await db.categories.find({"empresa_id": user.empresa_id}).to_list(1000)
    cat_names = [c["nombre"] for c in db_cats] if db_cats else ["General", "Alimentos", "Bebidas", "Limpieza"]

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Productos"

    # Hoja oculta con las categorías para el dropdown
    ws_cats = wb.create_sheet("Categorias")
    for i, nombre in enumerate(cat_names, start=1):
        ws_cats.cell(row=i, column=1, value=nombre)
    ws_cats.sheet_state = "hidden"

    HDR_FILL  = PatternFill("solid", fgColor="1a7a4a")
    REQ_FILL  = PatternFill("solid", fgColor="e8f5e9")
    OPT_FILL  = PatternFill("solid", fgColor="f3f4f6")
    THIN      = Border(
        left=Side(style="thin", color="cccccc"), right=Side(style="thin", color="cccccc"),
        top=Side(style="thin", color="cccccc"),  bottom=Side(style="thin", color="cccccc"),
    )
    WHITE_BOLD = Font(bold=True, color="FFFFFF", name="Calibri", size=11)
    NORM       = Font(name="Calibri", size=10)

    cols = [
        ("nombre",          28, "OBLIGATORIO. Nombre del producto."),
        ("tipo",            18, "OBLIGATORIO. Valores: codigo_barras  o  por_peso"),
        ("precio",          14, "OBLIGATORIO. Precio de venta (solo numeros). Se redondea al multiplo de 100 mas cercano."),
        ("categoria",       18, "OBLIGATORIO. Seleccionar de la lista desplegable."),
        ("precio_costo",    16, "Opcional. Precio de compra. Calcula el margen automaticamente con el precio de venta."),
        ("codigo_barras",   20, "Opcional. Si ya existe ese codigo el producto se ACTUALIZA."),
        ("sku",             16, "Opcional. Si se deja vacio se autogenera (prefijo + correlativo)."),
        ("stock",           12, "Opcional. Stock inicial. Por defecto: 0"),
        ("stock_minimo",    14, "Opcional. Alerta de stock bajo. Por defecto: 10"),
        ("clase",           14, "Opcional. Clase del producto: Normal o Combo. Por defecto: Normal"),
    ]

    for c, (header, width, _) in enumerate(cols, start=1):
        cell = ws.cell(row=1, column=c, value=header)
        cell.font      = WHITE_BOLD
        cell.fill      = HDR_FILL
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.border    = THIN
        ws.column_dimensions[get_column_letter(c)].width = width
    ws.row_dimensions[1].height = 22

    dv = DataValidation(type="list", formula1='"codigo_barras,por_peso"', allow_blank=False)
    dv.sqref = "B2:B1000"
    ws.add_data_validation(dv)

    # Dropdown de categorías referenciando la hoja oculta
    n_cats = len(cat_names)
    dv_cat = DataValidation(
        type="list",
        formula1=f"=Categorias!$A$1:$A${n_cats}",
        allow_blank=True,
    )
    dv_cat.sqref = "D2:D1000"
    ws.add_data_validation(dv_cat)

    dv_clase = DataValidation(type="list", formula1='"Normal,Combo"', allow_blank=True)
    dv_clase.sqref = "J2:J1000"
    ws.add_data_validation(dv_clase)

    for r in range(2, 202):
        for c in range(1, 11):
            cell = ws.cell(row=r, column=c)
            cell.fill   = REQ_FILL if c <= 4 else OPT_FILL
            cell.border = THIN
            cell.font   = NORM
        ws.row_dimensions[r].height = 18

    ws.freeze_panes = "A2"

    buf = _io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": "attachment; filename=plantilla_productos.xlsx"},
    )

@api_router.post("/products/import")
async def import_products(
    request: Request,
    file: UploadFile = File(...),
    user: User = Depends(require_role([UserRole.ADMIN]))
):
    import pandas as pd  # import perezoso: pandas/numpy solo se cargan si realmente se usa un import

    audit_origen = _audit_origen(request, "productos", "importacion")
    content = await file.read()
    filename = file.filename or ""

    try:
        if filename.endswith(".xlsx") or filename.endswith(".xls"):
            df = pd.read_excel(io.BytesIO(content))
        elif filename.endswith(".csv"):
            df = pd.read_csv(io.StringIO(content.decode("utf-8-sig")))
        else:
            raise HTTPException(status_code=400, detail="Formato no soportado. Use CSV o XLSX.")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Error al leer el archivo: {str(e)}")

    required_cols = {"nombre", "tipo", "precio", "categoria"}
    missing = required_cols - set(df.columns.str.strip().str.lower())
    if missing:
        raise HTTPException(status_code=400, detail=f"Columnas faltantes: {', '.join(missing)}")

    df.columns = df.columns.str.strip().str.lower()

    await db.products.update_many({"codigo_barras": None}, {"$unset": {"codigo_barras": ""}})
    try:
        await db.command("dropIndexes", "products", index="empresa_id_1_codigo_barras_1")
    except Exception:
        pass
    try:
        await db.command({
            "createIndexes": "products",
            "indexes": [{"key": {"empresa_id": 1, "codigo_barras": 1}, "name": "empresa_id_1_codigo_barras_1", "unique": True, "sparse": True}]
        })
    except Exception as _e:
        logger.error(f"FAILED to create sparse index: {_e}")

    categories = await db.categories.find({"empresa_id": user.empresa_id}).to_list(1000)
    cat_map = {c["nombre"].strip().lower(): c["id"] for c in categories}
    cat_name_map = {c["nombre"].strip().lower(): c["nombre"].strip() for c in categories}
    branches = await db.branches.find({"activo": True, "empresa_id": user.empresa_id}).to_list(1000)
    empresa_id = user.empresa_id
    total_rows = len(df)

    cfg = await db.configuration.find_one({"empresa_id": empresa_id}) or {}
    redondeo = cfg.get("redondeo_precio", 100)
    sku_enabled = cfg.get("sku_enabled", True)

    def _redondear(valor: float) -> float:
        import math
        if not redondeo:
            return round(valor, 2)
        return math.ceil(valor / redondeo) * redondeo

    async def generate():
        created = 0
        updated = 0
        errors = []
        new_categories = []

        for idx, row in df.iterrows():
            try:
                cat_nombre_raw = str(row.get("categoria", "")).strip()
                cat_nombre = cat_nombre_raw.lower()
                categoria_id = cat_map.get(cat_nombre)
                if not categoria_id:
                    new_cat = Category(empresa_id=empresa_id, nombre=cat_nombre_raw)
                    await db.categories.insert_one(new_cat.dict())
                    cat_map[cat_nombre] = new_cat.id
                    cat_name_map[cat_nombre] = cat_nombre_raw
                    new_categories.append(cat_nombre_raw)
                    categoria_id = new_cat.id

                raw_barcode = row.get("codigo_barras")
                if pd.notna(raw_barcode) and str(raw_barcode).strip() not in ("", "nan"):
                    try:
                        codigo_barras = str(int(float(str(raw_barcode).strip())))
                    except (ValueError, OverflowError):
                        codigo_barras = str(raw_barcode).strip()
                else:
                    codigo_barras = f"INT-{uuid.uuid4().hex[:10].upper()}"

                raw_sku = row.get("sku")
                sku = str(raw_sku).strip() if pd.notna(raw_sku) and str(raw_sku).strip() not in ("", "nan") else ""

                tipo = str(row.get("tipo", "codigo_barras")).strip()
                if tipo not in ("codigo_barras", "por_peso"):
                    tipo = "codigo_barras"

                raw_stock = row.get("stock")
                stock = int(float(raw_stock)) if pd.notna(raw_stock) and str(raw_stock).strip() not in ("", "nan") else 0

                raw_stock_min = row.get("stock_minimo")
                stock_minimo = int(float(raw_stock_min)) if pd.notna(raw_stock_min) and str(raw_stock_min).strip() not in ("", "nan") else 10

                raw_clase = row.get("clase", "")
                kind = "combo" if str(raw_clase).strip().lower() == "combo" else "normal"

                precio_raw = _redondear(float(row["precio"]))

                raw_costo = row.get("precio_costo")
                precio_costo = float(raw_costo) if pd.notna(raw_costo) and str(raw_costo).strip() not in ("", "nan") else None
                margen = round((precio_raw - precio_costo) / precio_costo * 100, 2) if precio_costo else None

                product_data = {
                    "nombre": str(row["nombre"]).strip(),
                    "codigo_barras": codigo_barras,
                    "tipo": tipo,
                    "kind": kind,
                    "precio": precio_raw,
                    "categoria_id": categoria_id,
                    "stock": stock,
                    "stock_minimo": stock_minimo,
                }
                existing = None
                if codigo_barras and not codigo_barras.startswith("INT-"):
                    existing = await db.products.find_one({"codigo_barras": codigo_barras, "empresa_id": empresa_id})

                if sku and (not existing or sku != existing.get("sku")):
                    sku_query = {"sku": sku, "empresa_id": empresa_id}
                    if existing:
                        sku_query["id"] = {"$ne": existing["id"]}
                    if await db.products.find_one(sku_query):
                        raise ValueError(f"el SKU '{sku}' ya pertenece a otro producto")

                if existing:
                    if sku:
                        product_data["sku"] = sku
                    await db.products.update_one(
                        {"id": existing["id"], "empresa_id": empresa_id},
                        {"$set": product_data}
                    )
                    bp_update = {"precio": precio_raw}
                    if precio_costo is not None:
                        bp_update["costo"] = precio_costo
                    if margen is not None:
                        bp_update["margen"] = margen
                    audit_row = _audit_cambios(existing["id"], None, existing, {"precio": precio_raw})
                    for _bp in await db.branch_products.find({"product_id": existing["id"], "empresa_id": empresa_id}).to_list(None):
                        audit_row += _audit_cambios(existing["id"], _bp["branch_id"], _bp, bp_update)
                    await registrar_log_precios(user, audit_origen, audit_row, detalle=f"Fila {idx + 2}")
                    await db.branch_products.update_many(
                        {"product_id": existing["id"], "empresa_id": empresa_id},
                        {"$set": bp_update}
                    )
                    updated += 1
                else:
                    product_data['codigo_barras'] = codigo_barras
                    product_data['sku'] = sku or (await _generate_next_sku(empresa_id) if sku_enabled else None)
                    product = Product(**product_data, empresa_id=empresa_id)
                    _pdoc = {k: v for k, v in product.model_dump().items() if v is not None}
                    await db.products.insert_one(_pdoc)
                    audit_row = _audit_cambios(product.id, None, None, {"precio": product.precio, "precio_por_peso": product.precio_por_peso})
                    for branch in branches:
                        bp_exists = await db.branch_products.find_one({
                            "product_id": product.id,
                            "branch_id": branch["id"],
                            "empresa_id": empresa_id
                        })
                        if not bp_exists:
                            bp_data = dict(
                                empresa_id=empresa_id,
                                product_id=product.id,
                                branch_id=branch["id"],
                                precio=product.precio,
                                precio_por_peso=product.precio_por_peso,
                                stock=product.stock,
                                stock_minimo=product.stock_minimo,
                            )
                            if precio_costo is not None:
                                bp_data["costo"] = precio_costo
                            if margen is not None:
                                bp_data["margen"] = margen
                            bp = BranchProduct(**bp_data)
                            await db.branch_products.insert_one(bp.dict())
                            audit_row += _audit_cambios(product.id, branch["id"], None, bp.dict())
                    await registrar_log_precios(user, audit_origen, audit_row, detalle=f"Fila {idx + 2}")
                    created += 1

            except Exception as e:
                errors.append(f"Fila {idx + 2}: {str(e)}")

            progress = int(((idx + 1) / total_rows) * 100)
            yield f"data: {json.dumps({'progress': progress, 'processed': idx + 1, 'total': total_rows})}\n\n"
            await asyncio.sleep(0)

        yield f"data: {json.dumps({'done': True, 'created': created, 'updated': updated, 'errors': errors, 'total_procesado': created + updated + len(errors), 'new_categories': new_categories})}\n\n"
        _trim_memory()

    return StreamingResponse(generate(), media_type="text/event-stream")


@api_router.get("/branch-products/import-template")
async def get_branch_import_template(
    branch_id: str,
    user: User = Depends(require_role([UserRole.ADMIN]))
):
    import io as _io
    import openpyxl
    from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
    from openpyxl.utils import get_column_letter
    from openpyxl.worksheet.datavalidation import DataValidation

    branch = await db.branches.find_one({"id": branch_id, "empresa_id": user.empresa_id})
    if not branch:
        raise HTTPException(status_code=404, detail="Sucursal no encontrada")

    db_cats = await db.categories.find({"empresa_id": user.empresa_id}).to_list(1000)
    cat_id_to_name = {c["id"]: c["nombre"] for c in db_cats}
    cat_names = [c["nombre"] for c in db_cats] if db_cats else ["General"]

    products = await db.products.find({"empresa_id": user.empresa_id, "activo": True}).to_list(5000)
    branch_prods = await db.branch_products.find({"branch_id": branch_id, "empresa_id": user.empresa_id}).to_list(5000)
    bp_map = {bp["product_id"]: bp for bp in branch_prods}

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Precios y Stock"

    ws_cats = wb.create_sheet("Categorias")
    for i, nombre in enumerate(cat_names, start=1):
        ws_cats.cell(row=i, column=1, value=nombre)
    ws_cats.sheet_state = "hidden"

    HDR_FILL  = PatternFill("solid", fgColor="1a7a4a")
    REF_FILL  = PatternFill("solid", fgColor="e8e8e8")
    REQ_FILL  = PatternFill("solid", fgColor="e8f5e9")
    OPT_FILL  = PatternFill("solid", fgColor="f3f4f6")
    THIN = Border(
        left=Side(style="thin", color="cccccc"), right=Side(style="thin", color="cccccc"),
        top=Side(style="thin", color="cccccc"),  bottom=Side(style="thin", color="cccccc"),
    )
    WHITE_BOLD = Font(bold=True, color="FFFFFF", name="Calibri", size=11)
    GRAY_BOLD  = Font(bold=True, color="555555", name="Calibri", size=10)
    NORM       = Font(name="Calibri", size=10)

    cols = [
        ("nombre",        28, "OBLIGATORIO para nuevos productos."),
        ("tipo",          18, "OBLIGATORIO para nuevos. Valores: codigo_barras  o  por_peso"),
        ("precio_venta",  14, "Precio de venta en esta sucursal. Se redondea."),
        ("categoria",     18, "OBLIGATORIO para nuevos. Seleccionar de la lista."),
        ("precio_costo",  16, "Opcional. Costo de compra. Recalcula el margen."),
        ("codigo_barras", 20, "REQUERIDO. Identifica el producto. Si no existe se crea solo en esta sucursal."),
        ("sku",           16, "Opcional, solo para nuevos productos. Si se deja vacio se autogenera."),
        ("stock",         12, "Opcional. Stock en esta sucursal."),
        ("stock_minimo",  14, "Opcional. Stock mínimo de alerta."),
        ("clase",         14, "Opcional. Normal o Combo."),
    ]

    for c, (header, width, _) in enumerate(cols, start=1):
        cell = ws.cell(row=1, column=c, value=header)
        cell.font = WHITE_BOLD
        cell.fill = HDR_FILL
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.border = THIN
        ws.column_dimensions[get_column_letter(c)].width = width
    ws.row_dimensions[1].height = 22
    ws.freeze_panes = "A2"

    dv_tipo = DataValidation(type="list", formula1='"codigo_barras,por_peso"', allow_blank=False)
    dv_tipo.sqref = "B2:B1000"
    ws.add_data_validation(dv_tipo)

    n_cats = len(cat_names)
    dv_cat = DataValidation(type="list", formula1=f"=Categorias!$A$1:$A${n_cats}", allow_blank=True)
    dv_cat.sqref = "D2:D1000"
    ws.add_data_validation(dv_cat)

    dv_clase = DataValidation(type="list", formula1='"Normal,Combo"', allow_blank=True)
    dv_clase.sqref = "J2:J1000"
    ws.add_data_validation(dv_clase)

    row = 2
    for prod in sorted(products, key=lambda p: p.get("nombre", "")):
        if not prod.get("codigo_barras") or prod["codigo_barras"].startswith("INT-"):
            continue
        bp = bp_map.get(prod["id"], {})
        cat_name = cat_id_to_name.get(prod.get("categoria_id", ""), "")
        kind_str = "Combo" if prod.get("kind") == "combo" else "Normal"
        cells_data = [
            (prod.get("nombre", ""),                               REF_FILL, GRAY_BOLD),
            (prod.get("tipo", "codigo_barras"),                    REF_FILL, GRAY_BOLD),
            (bp.get("precio", prod.get("precio", "")),             OPT_FILL, NORM),
            (cat_name,                                             REF_FILL, GRAY_BOLD),
            (bp.get("costo", ""),                                  OPT_FILL, NORM),
            (prod.get("codigo_barras", ""),                        REQ_FILL, GRAY_BOLD),
            (prod.get("sku", ""),                                  REF_FILL, GRAY_BOLD),
            (bp.get("stock", ""),                                  OPT_FILL, NORM),
            (bp.get("stock_minimo", prod.get("stock_minimo", "")), OPT_FILL, NORM),
            (kind_str,                                             OPT_FILL, NORM),
        ]
        for c, (value, fill, font) in enumerate(cells_data, start=1):
            cell = ws.cell(row=row, column=c, value=value)
            cell.fill = fill
            cell.border = THIN
            cell.font = font
        ws.row_dimensions[row].height = 18
        row += 1

    # Filas vacías para nuevos productos
    for _ in range(20):
        for c in range(1, len(cols) + 1):
            cell = ws.cell(row=row, column=c)
            cell.fill = REQ_FILL if c in (1, 2, 3, 4, 6) else OPT_FILL
            cell.border = THIN
            cell.font = NORM
        ws.row_dimensions[row].height = 18
        row += 1

    buf = _io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    safe_name = branch.get("nombre", "sucursal").replace(" ", "_")
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename=plantilla_precios_{safe_name}.xlsx"},
    )


@api_router.post("/branch-products/import")
async def import_branch_products(
    branch_id: str,
    request: Request,
    lista_completa: bool = Query(False),
    file: UploadFile = File(...),
    user: User = Depends(require_role([UserRole.ADMIN]))
):
    import pandas as pd  # import perezoso: pandas/numpy solo se cargan si realmente se usa un import

    audit_origen = _audit_origen(request, "sucursales", "importacion")
    branch = await db.branches.find_one({"id": branch_id, "empresa_id": user.empresa_id})
    if not branch:
        raise HTTPException(status_code=404, detail="Sucursal no encontrada")

    content = await file.read()
    filename = file.filename or ""

    try:
        if filename.endswith(".xlsx") or filename.endswith(".xls"):
            df = pd.read_excel(io.BytesIO(content))
        elif filename.endswith(".csv"):
            df = pd.read_csv(io.StringIO(content.decode("utf-8-sig")))
        else:
            raise HTTPException(status_code=400, detail="Formato no soportado. Use CSV o XLSX.")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Error al leer el archivo: {str(e)}")

    df.columns = df.columns.str.strip().str.lower()

    if "codigo_barras" not in df.columns:
        raise HTTPException(status_code=400, detail="Columna 'codigo_barras' es requerida.")

    empresa_id = user.empresa_id
    total_rows = len(df)

    cfg = await db.configuration.find_one({"empresa_id": empresa_id}) or {}
    redondeo = cfg.get("redondeo_precio", 100)
    sku_enabled = cfg.get("sku_enabled", True)

    categories = await db.categories.find({"empresa_id": empresa_id}).to_list(1000)
    cat_map = {c["nombre"].strip().lower(): c["id"] for c in categories}

    def _redondear(valor: float) -> float:
        import math
        if not redondeo:
            return round(valor, 2)
        return math.ceil(valor / redondeo) * redondeo

    def _parse_float(val):
        if pd.isna(val) or str(val).strip() in ("", "nan"):
            return None
        return float(val)

    def _parse_int(val, default=None):
        if pd.isna(val) or str(val).strip() in ("", "nan"):
            return default
        return int(float(val))

    async def generate():
        updated = 0
        created = 0
        skipped = 0
        errors = []
        imported_barcodes = set()   # barcodes procesados con éxito
        new_product_ids = []        # IDs de productos creados en esta importación

        for idx, row in df.iterrows():
            try:
                raw_barcode = row.get("codigo_barras")
                if pd.isna(raw_barcode) or str(raw_barcode).strip() in ("", "nan"):
                    skipped += 1
                    yield f"data: {json.dumps({'progress': int(((idx+1)/total_rows)*100), 'processed': idx+1, 'total': total_rows})}\n\n"
                    await asyncio.sleep(0)
                    continue

                try:
                    codigo_barras = str(int(float(str(raw_barcode).strip())))
                except (ValueError, OverflowError):
                    codigo_barras = str(raw_barcode).strip()

                # Parsear campos de sucursal
                precio_costo = _parse_float(row.get("precio_costo"))
                raw_precio = _parse_float(row.get("precio_venta"))
                precio_venta = _redondear(raw_precio) if raw_precio is not None else None
                raw_stock = _parse_int(row.get("stock"))
                raw_stock_min = _parse_int(row.get("stock_minimo"))

                margen = None
                if precio_costo is not None and precio_venta is not None and precio_costo > 0:
                    margen = round((precio_venta - precio_costo) / precio_costo * 100, 2)

                product = await db.products.find_one({"codigo_barras": codigo_barras, "empresa_id": empresa_id})

                if not product:
                    # Intentar crear el producto con los datos de la fila
                    raw_nombre = str(row.get("nombre", "")).strip()
                    raw_tipo = str(row.get("tipo", "codigo_barras")).strip()
                    raw_categoria = str(row.get("categoria", "")).strip()
                    raw_clase = str(row.get("clase", "")).strip().lower()

                    if not raw_nombre or precio_venta is None or not raw_categoria:
                        errors.append(f"Fila {idx+2}: código '{codigo_barras}' no encontrado. Para crear el producto complete nombre, precio_venta y categoria.")
                        yield f"data: {json.dumps({'progress': int(((idx+1)/total_rows)*100), 'processed': idx+1, 'total': total_rows})}\n\n"
                        await asyncio.sleep(0)
                        continue

                    tipo = raw_tipo if raw_tipo in ("codigo_barras", "por_peso") else "codigo_barras"
                    kind = "combo" if raw_clase == "combo" else "normal"
                    stock_minimo_prod = raw_stock_min if raw_stock_min is not None else 10

                    raw_sku = row.get("sku")
                    sku = str(raw_sku).strip() if pd.notna(raw_sku) and str(raw_sku).strip() not in ("", "nan") else ""
                    if sku and await db.products.find_one({"sku": sku, "empresa_id": empresa_id}):
                        errors.append(f"Fila {idx+2}: el SKU '{sku}' ya pertenece a otro producto.")
                        yield f"data: {json.dumps({'progress': int(((idx+1)/total_rows)*100), 'processed': idx+1, 'total': total_rows})}\n\n"
                        await asyncio.sleep(0)
                        continue
                    if not sku:
                        sku = await _generate_next_sku(empresa_id) if sku_enabled else None

                    cat_key = raw_categoria.lower()
                    categoria_id = cat_map.get(cat_key)
                    if not categoria_id:
                        new_cat = Category(empresa_id=empresa_id, nombre=raw_categoria)
                        await db.categories.insert_one(new_cat.dict())
                        cat_map[cat_key] = new_cat.id
                        categoria_id = new_cat.id

                    new_product = Product(
                        empresa_id=empresa_id,
                        nombre=raw_nombre,
                        codigo_barras=codigo_barras,
                        sku=sku,
                        tipo=tipo,
                        kind=kind,
                        precio=precio_venta,
                        categoria_id=categoria_id,
                        stock=raw_stock if raw_stock is not None else 0,
                        stock_minimo=stock_minimo_prod,
                    )
                    _pdoc = {k: v for k, v in new_product.model_dump().items() if v is not None}
                    await db.products.insert_one(_pdoc)

                    # Crear branch_product SOLO para esta sucursal (activo)
                    new_bp = BranchProduct(
                        empresa_id=empresa_id,
                        product_id=new_product.id,
                        branch_id=branch_id,
                        precio=precio_venta,
                        stock=raw_stock if raw_stock is not None else 0,
                        stock_minimo=stock_minimo_prod,
                        costo=precio_costo,
                        margen=margen,
                        activo=True,
                    )
                    await db.branch_products.insert_one(new_bp.dict())
                    await registrar_log_precios(
                        user, audit_origen,
                        _audit_cambios(new_product.id, None, None, {"precio": new_product.precio})
                        + _audit_cambios(new_product.id, branch_id, None, new_bp.dict()),
                        detalle=f"Fila {idx+2}")
                    imported_barcodes.add(codigo_barras)
                    new_product_ids.append(new_product.id)
                    created += 1
                    yield f"data: {json.dumps({'progress': int(((idx+1)/total_rows)*100), 'processed': idx+1, 'total': total_rows})}\n\n"
                    await asyncio.sleep(0)
                    continue

                # Producto existente: actualizar branch_product
                bp_update = {}
                if precio_venta is not None:
                    bp_update["precio"] = precio_venta
                if precio_costo is not None:
                    bp_update["costo"] = precio_costo
                if margen is not None:
                    bp_update["margen"] = margen
                elif precio_costo is not None:
                    existing_bp_pre = await db.branch_products.find_one({"product_id": product["id"], "branch_id": branch_id, "empresa_id": empresa_id})
                    precio_actual = (existing_bp_pre or {}).get("precio", product.get("precio", 0))
                    if precio_actual and precio_costo > 0:
                        bp_update["margen"] = round((precio_actual - precio_costo) / precio_costo * 100, 2)
                if raw_stock is not None:
                    bp_update["stock"] = raw_stock
                if raw_stock_min is not None:
                    bp_update["stock_minimo"] = raw_stock_min

                if not bp_update:
                    # Sin datos editables pero el barcode está en el archivo: contar como importado
                    imported_barcodes.add(codigo_barras)
                    skipped += 1
                    yield f"data: {json.dumps({'progress': int(((idx+1)/total_rows)*100), 'processed': idx+1, 'total': total_rows})}\n\n"
                    await asyncio.sleep(0)
                    continue

                existing_bp = await db.branch_products.find_one({"product_id": product["id"], "branch_id": branch_id, "empresa_id": empresa_id})
                if existing_bp:
                    bp_update["activo"] = True
                    await db.branch_products.update_one(
                        {"id": existing_bp["id"], "empresa_id": empresa_id},
                        {"$set": bp_update}
                    )
                    await registrar_log_precios(
                        user, audit_origen, _audit_cambios(product["id"], branch_id, existing_bp, bp_update),
                        detalle=f"Fila {idx+2}")
                else:
                    new_bp = BranchProduct(
                        empresa_id=empresa_id,
                        product_id=product["id"],
                        branch_id=branch_id,
                        precio=bp_update.get("precio", product.get("precio", 0)),
                        stock=bp_update.get("stock", 0),
                        stock_minimo=bp_update.get("stock_minimo", product.get("stock_minimo", 10)),
                        costo=bp_update.get("costo"),
                        margen=bp_update.get("margen"),
                        activo=True,
                    )
                    await db.branch_products.insert_one(new_bp.dict())
                    await registrar_log_precios(
                        user, audit_origen, _audit_cambios(product["id"], branch_id, None, new_bp.dict()),
                        detalle=f"Fila {idx+2}")

                imported_barcodes.add(codigo_barras)
                updated += 1

            except Exception as e:
                errors.append(f"Fila {idx+2}: {str(e)}")

            yield f"data: {json.dumps({'progress': int(((idx+1)/total_rows)*100), 'processed': idx+1, 'total': total_rows})}\n\n"
            await asyncio.sleep(0)

        # --- Lista completa: desactivar lo que no vino en el archivo ---
        desactivados = 0
        if lista_completa:
            all_products = await db.products.find({"empresa_id": empresa_id, "activo": True}).to_list(10000)
            for prod in all_products:
                cb = prod.get("codigo_barras") or ""
                if cb.startswith("INT-") or cb in imported_barcodes:
                    continue
                bp_existente = await db.branch_products.find_one({"product_id": prod["id"], "branch_id": branch_id, "empresa_id": empresa_id})
                if bp_existente:
                    if bp_existente.get("activo", True):
                        await db.branch_products.update_one({"id": bp_existente["id"]}, {"$set": {"activo": False}})
                        desactivados += 1
                else:
                    bp_inactivo = BranchProduct(
                        empresa_id=empresa_id,
                        product_id=prod["id"],
                        branch_id=branch_id,
                        precio=prod.get("precio", 0),
                        stock=0,
                        activo=False,
                    )
                    await db.branch_products.insert_one(bp_inactivo.dict())
                    desactivados += 1

            # Nuevos productos creados → inactivos en otras sucursales
            if new_product_ids:
                other_branches = await db.branches.find({"empresa_id": empresa_id, "activo": True, "id": {"$ne": branch_id}}).to_list(100)
                for prod_id in new_product_ids:
                    new_prod = await db.products.find_one({"id": prod_id, "empresa_id": empresa_id})
                    if not new_prod:
                        continue
                    for ob in other_branches:
                        exists = await db.branch_products.find_one({"product_id": prod_id, "branch_id": ob["id"], "empresa_id": empresa_id})
                        if not exists:
                            bp_ob = BranchProduct(
                                empresa_id=empresa_id,
                                product_id=prod_id,
                                branch_id=ob["id"],
                                precio=new_prod.get("precio", 0),
                                stock=0,
                                activo=False,
                            )
                            await db.branch_products.insert_one(bp_ob.dict())

        yield f"data: {json.dumps({'done': True, 'created': created, 'updated': updated, 'skipped': skipped, 'desactivados': desactivados, 'errors': errors, 'total_procesado': created + updated + skipped + len(errors)})}\n\n"
        _trim_memory()

    return StreamingResponse(generate(), media_type="text/event-stream")


@api_router.get("/products/{product_id}", response_model=Product)
async def get_product(product_id: str, user: User = Depends(get_current_user)):
    product = await db.products.find_one({"id": product_id, "empresa_id": user.empresa_id})
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    return Product(**product)

@api_router.get("/products/barcode/{barcode}", response_model=Product)
async def get_product_by_barcode(barcode: str, user: User = Depends(get_current_user)):
    product = await db.products.find_one({"codigo_barras": barcode, "empresa_id": user.empresa_id, "activo": True})
    if not product:
        # Fallback: permite escanear/leer también una etiqueta con el SKU
        product = await db.products.find_one({"sku": barcode, "empresa_id": user.empresa_id, "activo": True})
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    return Product(**product)

@api_router.put("/products/bulk-control-stock")
async def bulk_update_control_stock(data: BulkUpdateControlStockRequest, user: User = Depends(require_role([UserRole.ADMIN]))):
    if data.delete_all:
        query = {"empresa_id": user.empresa_id}
        if data.search:
            query["$or"] = _product_search_or(data.search)
        products = await db.products.find(query, {"id": 1}).to_list(None)
        ids = [p["id"] for p in products]
    else:
        ids = data.ids or []
    if not ids:
        return {"updated": 0}
    result = await db.products.update_many(
        {"id": {"$in": ids}, "empresa_id": user.empresa_id, "kind": {"$ne": "combo"}},
        {"$set": {"control_stock": data.control_stock}}
    )
    return {"updated": result.modified_count}

@api_router.put("/products/{product_id}", response_model=Product)
async def update_product(product_id: str, product_data: ProductUpdate, request: Request, user: User = Depends(require_role([UserRole.ADMIN]))):
    # Check if product exists for this empresa
    existing_product = await db.products.find_one({"id": product_id, "empresa_id": user.empresa_id})
    if not existing_product:
        raise HTTPException(status_code=404, detail="Product not found")

    if product_data.sku is not None:
        sku = product_data.sku.strip()
        if not sku:
            raise HTTPException(status_code=400, detail="SKU cannot be empty")
        if sku != existing_product.get("sku"):
            existing_sku = await db.products.find_one({"sku": sku, "empresa_id": user.empresa_id, "id": {"$ne": product_id}})
            if existing_sku:
                raise HTTPException(status_code=400, detail="SKU already exists")

    # Update fields (handle None-exclusive fields carefully)
    update_data = {k: v for k, v in product_data.dict().items() if v is not None}
    precio_costo = update_data.pop("precio_costo", None)
    # Explicitly include boolean and list fields even when falsy
    if product_data.control_stock is not None:
        update_data['control_stock'] = product_data.control_stock
    if product_data.activo is not None:
        update_data['activo'] = product_data.activo
    if product_data.combo_items is not None:
        update_data['combo_items'] = [ci.dict() for ci in product_data.combo_items]
    if product_data.sku is not None:
        update_data['sku'] = product_data.sku.strip()

    # Determine final kind (could be updated or existing)
    final_kind = update_data.get("kind") or existing_product.get("kind", "normal")
    if final_kind == ProductKind.COMBO:
        update_data["control_stock"] = False

    if update_data:
        await db.products.update_one({"id": product_id, "empresa_id": user.empresa_id}, {"$set": update_data})

    audit_origen = _audit_origen(request, "productos", "edicion_individual")
    audit_cambios = _audit_cambios(product_id, None, existing_product, update_data)

    # Update costo/margen in all branch_products if precio_costo provided
    # Use aggregation pipeline so each branch recomputes margen from its own precio
    if precio_costo is not None:
        for _bp in await db.branch_products.find({"product_id": product_id, "empresa_id": user.empresa_id}).to_list(None):
            audit_cambios += _audit_cambios(product_id, _bp["branch_id"], _bp, {"costo": precio_costo})
        await db.branch_products.update_many(
            {"product_id": product_id, "empresa_id": user.empresa_id},
            [{"$set": {
                "costo": precio_costo,
                "margen": {
                    "$cond": {
                        "if": {"$and": [{"$gt": [precio_costo, 0]}, {"$gt": ["$precio", 0]}]},
                        "then": {"$round": [
                            {"$multiply": [
                                {"$divide": [{"$subtract": ["$precio", precio_costo]}, precio_costo]},
                                100
                            ]},
                            2
                        ]},
                        "else": None
                    }
                }
            }}]
        )

    await registrar_log_precios(user, audit_origen, audit_cambios)
    updated_product = await db.products.find_one({"id": product_id, "empresa_id": user.empresa_id})
    return Product(**updated_product)

@api_router.delete("/products/bulk")
async def bulk_delete_products(data: BulkDeleteRequest, user: User = Depends(require_role([UserRole.ADMIN]))):
    if data.delete_all:
        query = {"empresa_id": user.empresa_id}
        if data.search:
            query["$or"] = _product_search_or(data.search)
        products_to_delete = await db.products.find(query, {"id": 1}).to_list(None)
        ids = [p["id"] for p in products_to_delete]
    else:
        ids = data.ids or []
    if not ids:
        return {"deleted": 0}
    result = await db.products.delete_many({"id": {"$in": ids}, "empresa_id": user.empresa_id})
    await db.branch_products.delete_many({"product_id": {"$in": ids}, "empresa_id": user.empresa_id})
    return {"deleted": result.deleted_count}

@api_router.delete("/products/{product_id}")
async def delete_product(product_id: str, user: User = Depends(require_role([UserRole.ADMIN]))):
    product = await db.products.find_one({"id": product_id, "empresa_id": user.empresa_id})
    if not product:
        raise HTTPException(status_code=404, detail="Producto no encontrado")
    await db.products.delete_one({"id": product_id, "empresa_id": user.empresa_id})
    await db.branch_products.delete_many({"product_id": product_id, "empresa_id": user.empresa_id})
    return {"ok": True}

# ===== CUSTOMERS =====

class Customer(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    empresa_id: str
    nombre: str
    tipo_documento: Optional[str] = "dni"
    documento: Optional[str] = None
    telefono: Optional[str] = None
    email: Optional[str] = None
    direccion: Optional[str] = None
    fecha_nacimiento: Optional[str] = None
    observaciones: Optional[str] = None
    activo: bool = True
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class CustomerCreate(BaseModel):
    nombre: str
    tipo_documento: Optional[str] = "dni"
    documento: Optional[str] = None
    telefono: Optional[str] = None
    email: Optional[str] = None
    direccion: Optional[str] = None
    fecha_nacimiento: Optional[str] = None
    observaciones: Optional[str] = None
    activo: bool = True

class CustomerUpdate(BaseModel):
    nombre: Optional[str] = None
    tipo_documento: Optional[str] = None
    documento: Optional[str] = None
    telefono: Optional[str] = None
    email: Optional[str] = None
    direccion: Optional[str] = None
    fecha_nacimiento: Optional[str] = None
    observaciones: Optional[str] = None
    activo: Optional[bool] = None

class CustomerBulkDeleteRequest(BaseModel):
    ids: Optional[List[str]] = None
    delete_all: bool = False
    search: Optional[str] = None

class CustomerBulkUpdateRequest(BaseModel):
    ids: Optional[List[str]] = None
    delete_all: bool = False
    search: Optional[str] = None
    activo: bool

@api_router.post("/customers", response_model=Customer)
async def create_customer(customer_data: CustomerCreate, user: User = Depends(require_role([UserRole.ADMIN, UserRole.SUPERVISOR, UserRole.CAJERO]))):
    customer = Customer(**customer_data.dict(), empresa_id=user.empresa_id)
    await db.customers.insert_one(customer.model_dump())
    return customer

@api_router.get("/customers")
async def get_customers(
    page: int = Query(1, ge=1),
    per_page: int = Query(50, ge=1, le=10000),
    search: Optional[str] = Query(None),
    activo: Optional[bool] = Query(None),
    user: User = Depends(get_current_user)
):
    query = {"empresa_id": user.empresa_id}
    if activo is not None:
        query["activo"] = activo
    if search:
        regex = {"$regex": re.escape(search), "$options": "i"}
        query["$or"] = [
            {"nombre": regex},
            {"documento": regex},
            {"email": regex},
            {"telefono": regex},
        ]
    total = await db.customers.count_documents(query)
    skip = (page - 1) * per_page
    raw = await db.customers.find(query).sort("nombre", 1).skip(skip).limit(per_page).to_list(per_page)
    result = []
    for c in raw:
        try:
            result.append(Customer(**c))
        except Exception as e:
            logger.warning(f"Skipping invalid customer {c.get('id')}: {e}")
    return {
        "items": [c.dict() for c in result],
        "total": total,
        "page": page,
        "per_page": per_page,
        "total_pages": max(1, -(-total // per_page))
    }

@api_router.get("/customers/check-documento")
async def check_documento_existente(
    tipo_documento: str,
    documento: str,
    exclude_id: Optional[str] = None,
    user: User = Depends(get_current_user),
):
    tipo = tipo_documento.lower()
    clean = re.sub(r'\D', '', documento)
    base_q = {"empresa_id": user.empresa_id}
    if exclude_id:
        base_q["id"] = {"$ne": exclude_id}

    CUSTOMER_PROJ = {"_id": 0, "id": 1, "nombre": 1, "tipo_documento": 1, "documento": 1,
                     "telefono": 1, "email": 1, "direccion": 1, "activo": 1,
                     "fecha_nacimiento": 1, "observaciones": 1}

    def _hit(doc): return {"existe": True, **{k: doc.get(k) for k in CUSTOMER_PROJ if k != "_id"}}

    # 1. Coincidencia exacta (mismo tipo + mismo valor)
    exact = await db.customers.find_one(
        {**base_q, "tipo_documento": tipo, "documento": documento}, CUSTOMER_PROJ,
    )
    if exact:
        return _hit(exact)

    # Helper: strip guiones/espacios del documento almacenado
    strip_expr = {
        "$replaceAll": {
            "input": {"$replaceAll": {"input": "$documento", "find": "-", "replacement": ""}},
            "find": " ", "replacement": "",
        }
    }

    # 2. DNI → busca CUIT/CUIL que contengan ese DNI en las posiciones 2-9
    if tipo == "dni" and len(clean) >= 7:
        dni_padded = clean.zfill(8)
        pipeline = [
            {"$match": {**base_q, "tipo_documento": {"$in": ["cuit", "cuil"]}}},
            {"$addFields": {"doc_digits": strip_expr}},
            {"$match": {"$expr": {"$eq": [{"$substr": ["$doc_digits", 2, 8]}, dni_padded]}}},
            {"$limit": 1},
            {"$project": CUSTOMER_PROJ},
        ]
        rows = await db.customers.aggregate(pipeline).to_list(1)
        if rows:
            return _hit(rows[0])

    # 3. CUIT/CUIL → extrae el DNI de las posiciones 2-9 y busca clientes con ese DNI
    elif tipo in ("cuit", "cuil") and len(clean) == 11:
        dni_from_cuit = clean[2:10]
        dni_no_pad    = str(int(dni_from_cuit))
        pipeline = [
            {"$match": {**base_q, "tipo_documento": "dni"}},
            {"$addFields": {"doc_digits": strip_expr}},
            {"$match": {"$or": [{"doc_digits": dni_from_cuit}, {"doc_digits": dni_no_pad}]}},
            {"$limit": 1},
            {"$project": CUSTOMER_PROJ},
        ]
        rows = await db.customers.aggregate(pipeline).to_list(1)
        if rows:
            return _hit(rows[0])

    return {"existe": False}

@api_router.get("/customers/{customer_id}", response_model=Customer)
async def get_customer(customer_id: str, user: User = Depends(get_current_user)):
    c = await db.customers.find_one({"id": customer_id, "empresa_id": user.empresa_id})
    if not c:
        raise HTTPException(status_code=404, detail="Cliente no encontrado")
    return Customer(**c)

@api_router.put("/customers/{customer_id}", response_model=Customer)
async def update_customer(customer_id: str, customer_data: CustomerUpdate, user: User = Depends(require_role([UserRole.ADMIN]))):
    c = await db.customers.find_one({"id": customer_id, "empresa_id": user.empresa_id})
    if not c:
        raise HTTPException(status_code=404, detail="Cliente no encontrado")
    update_data = {k: v for k, v in customer_data.dict().items() if v is not None}
    if update_data:
        await db.customers.update_one({"id": customer_id, "empresa_id": user.empresa_id}, {"$set": update_data})
    updated = await db.customers.find_one({"id": customer_id, "empresa_id": user.empresa_id})
    return Customer(**updated)

@api_router.put("/customers/bulk-status")
async def bulk_update_customer_status(data: CustomerBulkUpdateRequest, user: User = Depends(require_role([UserRole.ADMIN]))):
    query = {"empresa_id": user.empresa_id}
    if not data.delete_all:
        if not data.ids:
            raise HTTPException(status_code=400, detail="No se especificaron IDs")
        query["id"] = {"$in": data.ids}
    elif data.search:
        regex = {"$regex": re.escape(data.search), "$options": "i"}
        query["$or"] = [{"nombre": regex}, {"documento": regex}, {"email": regex}, {"telefono": regex}]
    result = await db.customers.update_many(query, {"$set": {"activo": data.activo}})
    return {"updated": result.modified_count}

@api_router.delete("/customers/bulk")
async def bulk_delete_customers(data: CustomerBulkDeleteRequest, user: User = Depends(require_role([UserRole.ADMIN]))):
    query = {"empresa_id": user.empresa_id}
    if not data.delete_all:
        if not data.ids:
            raise HTTPException(status_code=400, detail="No se especificaron IDs")
        query["id"] = {"$in": data.ids}
    elif data.search:
        regex = {"$regex": re.escape(data.search), "$options": "i"}
        query["$or"] = [{"nombre": regex}, {"documento": regex}, {"email": regex}, {"telefono": regex}]
    result = await db.customers.delete_many(query)
    return {"deleted": result.deleted_count}

@api_router.delete("/customers/{customer_id}")
async def delete_customer(customer_id: str, user: User = Depends(require_role([UserRole.ADMIN]))):
    c = await db.customers.find_one({"id": customer_id, "empresa_id": user.empresa_id})
    if not c:
        raise HTTPException(status_code=404, detail="Cliente no encontrado")
    await db.customers.delete_one({"id": customer_id, "empresa_id": user.empresa_id})
    return {"ok": True}

async def _consultar_cuit_cuitonline(cuit_clean: str) -> dict:
    """Scraper de cuitonline.com como fallback cuando ARCA SOAP no está disponible."""
    async with httpx.AsyncClient(timeout=10, follow_redirects=True) as client:
        resp = await client.get(
            f"https://www.cuitonline.com/search.php?q={cuit_clean}",
            headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
                     "Accept": "text/html,application/xhtml+xml"},
        )
        if resp.status_code != 200:
            raise RuntimeError(f"cuitonline.com devolvió {resp.status_code}")
        html = resp.text

    # Extraer nombre del h2.denominacion
    m = re.search(r'<h2[^>]+class="denominacion"[^>]*>(.*?)</h2>', html, re.IGNORECASE | re.DOTALL)
    if not m:
        raise LookupError("CUIT no encontrado")
    nombre = re.sub(r'<[^>]+>', '', m.group(1)).strip()
    if not nombre:
        raise LookupError("CUIT no encontrado")

    # Tipo de persona
    tipo = "JURIDICA" if "persona jur" in html.lower() else "FISICA"

    return {"nombre": nombre, "tipo_persona": tipo, "estado_clave": "", "direccion": None}


@api_router.get("/afip/consultar-cuit/{cuit}")
async def consultar_cuit_afip(cuit: str, user: User = Depends(get_current_user)):
    cuit_clean = re.sub(r'\D', '', cuit)
    if len(cuit_clean) != 11:
        raise HTTPException(status_code=400, detail="CUIT inválido, debe tener 11 dígitos")
    try:
        return await _consultar_cuit_cuitonline(cuit_clean)
    except LookupError:
        raise HTTPException(status_code=404, detail="CUIT no encontrado en el padrón de AFIP")
    except Exception as e:
        logger.warning(f"cuitonline.com falló para CUIT {cuit_clean}: {e}")
        raise HTTPException(status_code=503, detail="Servicio de consulta AFIP no disponible en este momento")

# User management routes
@api_router.get("/users", response_model=List[User])
async def get_users(user: User = Depends(require_role([UserRole.ADMIN, UserRole.SUPERVISOR]))):
    users = await db.users.find({"empresa_id": user.empresa_id}).to_list(1000)
    return [User(**u) for u in users]

@api_router.put("/users/{user_id}", response_model=User)
async def update_user(user_id: str, user_data: UserUpdate, current_user: User = Depends(require_role([UserRole.ADMIN]))):
    user = await db.users.find_one({"id": user_id, "empresa_id": current_user.empresa_id})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    update_data = {k: v for k, v in user_data.dict().items() if v is not None}
    # Allow explicitly setting branch_ids to empty list (removing all branch assignments)
    if user_data.branch_ids is not None:
        update_data["branch_ids"] = user_data.branch_ids
    if update_data:
        await db.users.update_one({"id": user_id, "empresa_id": current_user.empresa_id}, {"$set": update_data})
    updated = await db.users.find_one({"id": user_id, "empresa_id": current_user.empresa_id})
    return User(**updated)

# Configuration routes
@api_router.get("/config", response_model=Configuration)
async def get_configuration(user: User = Depends(get_current_user)):
    config = await db.configuration.find_one({"empresa_id": user.empresa_id})
    if not config:
        # Create default configuration if none exists for this empresa
        default_config = Configuration(empresa_id=user.empresa_id)
        await db.configuration.insert_one(default_config.dict())
        return default_config
    return Configuration(**config)

@api_router.put("/config", response_model=Configuration)
async def update_configuration(config_data: ConfigurationUpdate, user: User = Depends(require_role([UserRole.ADMIN]))):
    # Get current configuration for this empresa
    current_config = await db.configuration.find_one({"empresa_id": user.empresa_id})
    if not current_config:
        current_config = Configuration(empresa_id=user.empresa_id).dict()
        await db.configuration.insert_one(current_config)

    # Update fields (allow company_logo to be explicitly set to null)
    raw = config_data.dict(exclude_unset=True)
    update_data = {k: v for k, v in raw.items() if v is not None or k == 'company_logo'}
    update_data['updated_at'] = datetime.now(timezone.utc)

    if update_data:
        await db.configuration.update_one({"empresa_id": user.empresa_id}, {"$set": update_data})

    updated_config = await db.configuration.find_one({"empresa_id": user.empresa_id})
    return Configuration(**updated_config)

@api_router.post("/config/upload-logo")
async def upload_logo(file: UploadFile = File(...), user: User = Depends(require_role([UserRole.ADMIN]))):
    # Validate file type
    if not file.content_type.startswith('image/'):
        raise HTTPException(status_code=400, detail="File must be an image")

    # Validate file size (max 2MB)
    content = await file.read()
    file_size = len(content)

    if file_size > 2 * 1024 * 1024:  # 2MB
        raise HTTPException(status_code=400, detail="File size must be less than 2MB")

    # Convert to base64
    base64_image = base64.b64encode(content).decode('utf-8')
    logo_data_url = f"data:{file.content_type};base64,{base64_image}"

    # Update configuration for this empresa
    await db.configuration.update_one({"empresa_id": user.empresa_id}, {"$set": {
        "company_logo": logo_data_url,
        "updated_at": datetime.now(timezone.utc)
    }})

    return {"message": "Logo uploaded successfully", "logo_url": logo_data_url}

# ─── Helpers de facturación ───────────────────────────────────────────────────

# Tipos de comprobante soportados (sin notas de crédito)
TIPOS_COMPROBANTE_FACTURA = {1, 6, 11, 2, 7}   # A, B, C, NDebA, NDebB

# Tope de comprobantes electrónicos por mes calendario, por plan. Un plan ausente de este dict
# (ej. "empresarial") factura sin límite. Solo cuenta ventas donde se pidió un comprobante AFIP
# (tipo_comprobante != None); no cuenta notas de crédito automáticas por devolución.
LIMITE_COMPROBANTES_MENSUAL: dict[str, int] = {"profesional": 800}

async def _contar_comprobantes_mes(empresa_id: str) -> int:
    """Comprobantes AFIP pedidos en el mes calendario en curso (autorizados o en contingencia:
    el número de comprobante ya quedó asignado en ambos casos)."""
    inicio_mes = datetime.now(timezone.utc).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    return await db.sales.count_documents({
        "empresa_id": empresa_id,
        "tipo_comprobante": {"$ne": None},
        "fecha": {"$gte": inicio_mes},
    })

# Alícuotas IVA AFIP: tax_rate (decimal) → id interno WSFE
_IVA_ALICUOTA = [(0.27, 6), (0.21, 5), (0.105, 4), (0.05, 8), (0.025, 9), (0.0, 3)]

def prepare_invoice_payload(
    sale_dict: dict,
    afip_cfg: dict,
    tipo_cbte: int,
    tax_rate: float = 0.0,
) -> dict:
    """
    Arma la estructura mínima de datos que necesita cualquier
    librería AFIP/ARCA (ej. pyafipws, zeep, ARCA REST) para
    autorizar un comprobante electrónico (FECAESolicitar / fe_comp_consultar).

    No llama al WS — sólo prepara y devuelve el payload estructurado
    para su uso posterior o para almacenamiento en contingencia.
    """
    from datetime import datetime as _dt

    # Alícuota IVA más cercana al tax_rate configurado
    alicuota_id = min(_IVA_ALICUOTA, key=lambda x: abs(x[0] - tax_rate))[1]

    # Condición IVA receptor → DocTipo AFIP
    condicion_raw = (sale_dict.get("condicion_iva_receptor") or "consumidor_final").lower()
    if any(k in condicion_raw for k in ("responsable_inscripto", " ri", "monotributista", " mo", "exento", " ex")):
        doc_tipo = 80   # CUIT
        cuit_raw = str(sale_dict.get("cuit_receptor") or "").replace("-", "").replace(" ", "")
        try:
            doc_nro = int(cuit_raw) if cuit_raw.isdigit() else 0
        except (ValueError, TypeError):
            doc_nro = 0
    else:
        doc_tipo = 99   # Consumidor Final
        doc_nro = 0

    subtotal       = float(sale_dict.get("subtotal", 0))
    descuento      = float(sale_dict.get("descuento", 0))
    imp_trib       = float(sale_dict.get("impuestos_extra_total", 0))
    imp_total      = float(sale_dict.get("total", 0))

    # Neto gravado (base IVA) = subtotal menos descuento proporcional
    imp_neto = max(0.0, round(subtotal - descuento, 2))
    imp_iva  = round(imp_neto * tax_rate, 2)

    iva_detalle = []
    if alicuota_id != 3 and imp_iva > 0:
        iva_detalle = [{"id": alicuota_id, "base_imp": imp_neto, "importe": imp_iva}]

    items_payload = []
    for it in sale_dict.get("items", []):
        qty   = float(it.get("cantidad", 1))
        price = float(it.get("precio_unitario", 0))
        sub   = float(it.get("subtotal") or price * qty)
        items_payload.append({
            "descripcion":      it.get("nombre") or it.get("producto_id", ""),
            "cantidad":         qty,
            "precio_unitario":  round(price, 2),
            "subtotal_neto":    round(sub, 2),
            "imp_iva":          round(sub * tax_rate, 2),
            "alicuota_iva_id":  alicuota_id,
        })

    return {
        # ── Emisor ──────────────────────────────────────────────
        "cuit_emisor":            afip_cfg.get("cuit", ""),
        "razon_social":           afip_cfg.get("razon_social", ""),
        "domicilio_fiscal":       afip_cfg.get("domicilio_fiscal", ""),
        "condicion_iva_emisor":   afip_cfg.get("condicion_iva_emisor", "RI"),
        "iibb":                   afip_cfg.get("iibb", ""),
        "inicio_actividades":     afip_cfg.get("inicio_actividades", ""),
        "punto_venta":            afip_cfg.get("punto_venta", 1),
        # ── Comprobante ─────────────────────────────────────────
        "tipo_cbte":  tipo_cbte,         # 1=FactA 6=FactB 11=FactC 2=NDebA 7=NDebB
        "fecha_cbte": _dt.now().strftime("%Y%m%d"),
        "concepto":   afip_cfg.get("concepto_default", 1),  # 1=Productos 2=Servicios 3=Ambos
        # ── Receptor ────────────────────────────────────────────
        "tipo_doc":              doc_tipo,     # 80=CUIT 99=ConsumidorFinal
        "nro_doc":               doc_nro,
        "condicion_iva_receptor": condicion_raw,
        "cuit_receptor":          sale_dict.get("cuit_receptor"),
        # ── Moneda ──────────────────────────────────────────────
        "mon_id":    "PES",
        "mon_cotiz": 1.0,
        # ── Importes ────────────────────────────────────────────
        "imp_neto":      imp_neto,      # neto gravado (base IVA)
        "imp_iva":       imp_iva,       # total IVA calculado sobre neto
        "imp_trib":      round(imp_trib, 2),   # otros tributos / percepciones
        "imp_tot_conc":  0.0,           # no gravado
        "imp_op_ex":     0.0,           # operaciones exentas
        "imp_total":     round(imp_total, 2),
        "descuento":     round(descuento, 2),
        # ── IVA detalle (requerido por WSFE) ────────────────────
        "iva": iva_detalle,
        # ── Items (para PDF / display) ──────────────────────────
        "items": items_payload,
    }


# Sales routes
@api_router.post("/sales", response_model=Sale)
async def create_sale(sale_data: SaleCreate, user: User = Depends(get_current_user)):
    # Check if user has an open cash session for the active branch
    if not user.branch_id:
        raise HTTPException(status_code=400, detail="Debe seleccionar una sucursal antes de realizar ventas")
    current_session = await db.cash_sessions.find_one({
        "user_id": user.id,
        "empresa_id": user.empresa_id,
        "branch_id": user.branch_id,
        "status": CashSessionStatus.ABIERTA
    })
    if not current_session:
        raise HTTPException(status_code=400, detail="Debe abrir una caja en esta sucursal antes de realizar ventas")

    if sale_data.tipo_comprobante is not None and sale_data.tipo_comprobante in TIPOS_COMPROBANTE_FACTURA:
        suscripcion_actual = await _get_or_create_suscripcion(user.empresa_id)
        plan_tier_actual = suscripcion_actual.get("plan_tier", "profesional")
        limite_comprobantes = LIMITE_COMPROBANTES_MENSUAL.get(plan_tier_actual)
        if limite_comprobantes is not None:
            comprobantes_usados = await _contar_comprobantes_mes(user.empresa_id)
            if comprobantes_usados >= limite_comprobantes:
                raise HTTPException(
                    status_code=400,
                    detail=f"Alcanzaste el límite de {limite_comprobantes} comprobantes electrónicos de este mes del plan Profesional. Actualizá al plan Empresarial para emitir sin límite, o completá esta venta como ticket."
                )

    # Get current configuration for tax rate
    config = await db.configuration.find_one({"empresa_id": user.empresa_id})
    tax_rate = config['tax_rate'] if config else 0.12  # Default 12%
    auto_update_inventory = config.get('auto_update_inventory', True) if config else True
    allow_negative_stock = config.get('allow_negative_stock', False) if config else False

    # Verify products and calculate totals
    total_amount = 0          # neto (con descuento por ítem aplicado)
    total_bruto = 0           # sin descuento por ítem (para calcular descuento_items)
    validated_items = []

    for item in sale_data.items:
        precio_unitario = None
        costo_unitario = None
        product_nombre = None

        # Always fetch global product to know kind/control_stock
        global_product = await db.products.find_one({"id": item.producto_id, "empresa_id": user.empresa_id, "activo": True})
        if not global_product:
            raise HTTPException(status_code=400, detail="Producto no encontrado")

        product_kind = global_product.get('kind', 'normal')
        control_stock = global_product.get('control_stock', True)

        if product_kind == 'combo':
            # Resolve price from branch or global
            if user.branch_id:
                branch_product = await db.branch_products.find_one({
                    "product_id": item.producto_id,
                    "branch_id": user.branch_id,
                    "empresa_id": user.empresa_id,
                    "activo": True
                })
                if branch_product:
                    precio_unitario = branch_product.get('precio_por_peso') or branch_product['precio']
                    costo_unitario = branch_product.get('costo')
            if precio_unitario is None:
                precio_unitario = global_product.get('precio_por_peso') or global_product['precio']
            product_nombre = global_product['nombre']

            # Deduct stock from each combo component
            combo_items = global_product.get('combo_items', [])
            combo_components_deducted = {}
            for ci in combo_items:
                comp = await db.products.find_one({"id": ci['product_id'], "empresa_id": user.empresa_id})
                comp_control = comp.get('control_stock', True) if comp else False
                if not comp or not comp_control or not auto_update_inventory:
                    continue
                comp_cantidad = ci['cantidad'] * item.cantidad
                deducted = False
                comp_stock_ok = True
                if user.branch_id:
                    comp_bp = await db.branch_products.find_one({
                        "product_id": ci['product_id'],
                        "branch_id": user.branch_id,
                        "empresa_id": user.empresa_id,
                        "activo": True
                    })
                    if comp_bp:
                        if comp_bp.get('stock', 0) < comp_cantidad:
                            if not allow_negative_stock:
                                raise HTTPException(status_code=400, detail=f"Stock insuficiente para {comp['nombre']} (componente del combo)")
                            comp_stock_ok = False
                        else:
                            await db.branch_products.update_one(
                                {"product_id": ci['product_id'], "branch_id": user.branch_id, "empresa_id": user.empresa_id},
                                {"$inc": {"stock": -int(comp_cantidad)}}
                            )
                        deducted = True
                if not deducted:
                    if comp.get('stock', 0) < comp_cantidad:
                        if not allow_negative_stock:
                            raise HTTPException(status_code=400, detail=f"Stock insuficiente para {comp['nombre']} (componente del combo)")
                        comp_stock_ok = False
                    else:
                        await db.products.update_one(
                            {"id": ci['product_id'], "empresa_id": user.empresa_id},
                            {"$inc": {"stock": -int(comp_cantidad)}}
                        )
                combo_components_deducted[ci['product_id']] = comp_stock_ok

        else:
            # Normal product: try branch first
            manage_stock = control_stock and auto_update_inventory
            stock_deducted = True
            if user.branch_id:
                branch_product = await db.branch_products.find_one({
                    "product_id": item.producto_id,
                    "branch_id": user.branch_id,
                    "empresa_id": user.empresa_id,
                    "activo": True
                })
                if branch_product:
                    insuficiente = manage_stock and branch_product.get('stock', 0) < item.cantidad
                    if insuficiente and not allow_negative_stock:
                        raise HTTPException(status_code=400, detail=f"Stock insuficiente para {global_product['nombre']}")
                    precio_unitario = branch_product.get('precio_por_peso') or branch_product.get('precio')
                    costo_unitario = branch_product.get('costo')
                    if manage_stock:
                        if insuficiente:
                            stock_deducted = False
                        else:
                            await db.branch_products.update_one(
                                {"product_id": item.producto_id, "branch_id": user.branch_id, "empresa_id": user.empresa_id},
                                {"$inc": {"stock": -int(item.cantidad)}}
                            )
                    product_nombre = global_product['nombre']

            # Fall back to global product
            if precio_unitario is None:
                insuficiente = manage_stock and global_product.get('stock', 0) < item.cantidad
                if insuficiente and not allow_negative_stock:
                    raise HTTPException(status_code=400, detail=f"Stock insuficiente para {global_product['nombre']}")
                precio_unitario = global_product.get('precio_por_peso') or global_product.get('precio')
                product_nombre = global_product['nombre']
                if manage_stock:
                    if insuficiente:
                        stock_deducted = False
                    else:
                        await db.products.update_one(
                            {"id": item.producto_id, "empresa_id": user.empresa_id},
                            {"$inc": {"stock": -int(item.cantidad)}}
                        )

        # Costo unitario al momento de la venta (snapshot): branch_product si lo hubo,
        # si no el costo global del producto.
        if costo_unitario is None:
            costo_unitario = global_product.get('costo')

        # Calculate subtotal (aplica el % de descuento por ítem, si lo hay)
        if precio_unitario is None:
            raise HTTPException(status_code=400, detail=f"No se pudo determinar el precio para {product_nombre or item.producto_id}")
        descuento_pct = item.descuento or 0.0
        precio_neto = precio_unitario * (1 - descuento_pct / 100.0) if descuento_pct else precio_unitario
        subtotal = item.cantidad * precio_neto
        validated_items.append(SaleItem(
            producto_id=item.producto_id,
            nombre=product_nombre,
            cantidad=item.cantidad,
            precio_unitario=precio_neto,
            precio_unitario_bruto=precio_unitario if descuento_pct else None,
            costo_unitario=costo_unitario,
            subtotal=subtotal,
            descuento=descuento_pct,
            stock_deducted=None if product_kind == 'combo' else stock_deducted,
            combo_components_deducted=combo_components_deducted if product_kind == 'combo' else None,
        ))
        total_amount += subtotal
        total_bruto += item.cantidad * precio_unitario

    # Generate invoice number
    branch_id_for_sale = current_session.get('branch_id') or user.branch_id
    last_sale = await db.sales.find_one(
        {"branch_id": branch_id_for_sale, "empresa_id": user.empresa_id},
        sort=[("fecha", -1)]
    )
    if last_sale and last_sale.get('numero_factura'):
        last_number = int(last_sale['numero_factura'].split('-')[-1])
        numero_factura = f"FAC-{last_number + 1:06d}"
    else:
        numero_factura = "FAC-000001"

    # Calculate totals (total_amount ya viene neto de descuentos por ítem)
    subtotal = total_amount
    descuento_items = round(total_bruto - total_amount, 2)
    impuestos = total_amount * tax_rate
    base_total = total_amount * (1 + tax_rate)
    # Apply payment method adjustment
    adjustments = (config.get('payment_method_adjustments') or {}) if config else {}
    descuento = sale_data.descuento or 0.0
    impuestos_extra_total = sale_data.impuestos_extra_total or 0.0
    if sale_data.pagos and len(sale_data.pagos) > 1:
        adjustment_amount = 0
    else:
        adjustment_pct = adjustments.get(sale_data.metodo_pago.value, 0.0)
        adjustment_amount = base_total * (adjustment_pct / 100.0)
    total = base_total + adjustment_amount - descuento + impuestos_extra_total

    # Create sale
    sale = Sale(
        empresa_id=user.empresa_id,
        cajero_id=user.id,
        branch_id=branch_id_for_sale,
        session_id=current_session['id'],
        items=validated_items,
        subtotal=subtotal,
        impuestos=impuestos,
        total=total,
        metodo_pago=sale_data.metodo_pago,
        pagos=sale_data.pagos if (sale_data.pagos and len(sale_data.pagos) > 1) else None,
        numero_factura=numero_factura,
        cliente_id=sale_data.cliente_id,
        descuento=descuento,
        descuento_items=descuento_items,
        impuestos_extra_total=impuestos_extra_total,
        condicion_iva_receptor=sale_data.condicion_iva_receptor,
        observaciones_comprobante=sale_data.observaciones_comprobante,
        tipo_comprobante=sale_data.tipo_comprobante,
        vendido_pedidosya=sale_data.vendido_pedidosya or False,
    )

    await db.sales.insert_one(sale.dict())

    # Update cash session
    await db.cash_sessions.update_one(
        {"id": current_session['id'], "empresa_id": user.empresa_id},
        {"$inc": {"monto_ventas": total}}
    )

    # Create cash movement
    if sale_data.pagos and len(sale_data.pagos) > 1:
        pago_desc = ' + '.join(f"{p.metodo.value.capitalize()} ${p.monto:.0f}" for p in sale_data.pagos)
    else:
        pago_desc = sale_data.metodo_pago.value.capitalize()
    movement = CashMovement(
        empresa_id=user.empresa_id,
        session_id=current_session['id'],
        tipo=MovementType.VENTA,
        monto=total,
        descripcion=f"Venta {numero_factura} - {pago_desc}",
        venta_id=sale.id
    )
    await db.cash_movements.insert_one(movement.dict())

    # ── Facturación electrónica ARCA/AFIP ─────────────────────────────────────
    # Solo se procesa cuando el panel de Factura seleccionó un tipo de comprobante
    # explícito (distinto de "ticket"). tipo_cbte=None significa venta sin comprobante.
    tipo_cbte = sale_data.tipo_comprobante  # None → ticket, no genera comprobante

    if tipo_cbte is not None and tipo_cbte in TIPOS_COMPROBANTE_FACTURA:
        afip_cfg = await db.afip_config.find_one({"empresa_id": user.empresa_id, "activo": True})
        if afip_cfg:
            # Armar payload mínimo (estructura para librería AFIP/ARCA)
            sale_dict_for_invoice = {
                **sale.dict(),
                "condicion_iva_receptor": sale_data.condicion_iva_receptor,
                "cuit_receptor": sale_data.cuit_receptor,
            }
            factura_payload = prepare_invoice_payload(
                sale_dict_for_invoice, afip_cfg, tipo_cbte, tax_rate
            )

            # Persistir payload y marcar tipo de comprobante
            await db.sales.update_one({"id": sale.id}, {"$set": {
                "factura_payload":   factura_payload,
                "tipo_comprobante":  tipo_cbte,
                "afip_estado":       "sin_cae",
            }})
            sale.factura_payload  = factura_payload
            sale.tipo_comprobante = tipo_cbte
            sale.afip_estado      = "sin_cae"

            # Si hay certificado disponible → solicitar CAE (contingencia si falla)
            if afip_cfg.get("cert_pem") and afip_cfg.get("key_pem_encrypted"):
                try:
                    token, sign = await _afip_service.get_token_sign(afip_cfg, db, SECRET_KEY)
                    cae_result = await _afip_service.solicitar_cae(
                        sale.dict(), afip_cfg, token, sign, tipo_cbte,
                        cuit_receptor=sale_data.cuit_receptor
                    )
                    afip_update = {
                        "cae":                 cae_result["cae"],
                        "cae_vencimiento":     cae_result["cae_vencimiento"],
                        "afip_estado":         "autorizado",
                        "nro_comprobante_afip": cae_result["nro_comprobante"],
                    }
                    await db.sales.update_one({"id": sale.id}, {"$set": afip_update})
                    sale.cae                 = cae_result["cae"]
                    sale.cae_vencimiento     = cae_result["cae_vencimiento"]
                    sale.afip_estado         = "autorizado"
                    sale.nro_comprobante_afip = cae_result["nro_comprobante"]
                except Exception as afip_err:
                    logger.warning(f"AFIP contingencia para venta {sale.id}: {afip_err}")
                    await db.sales.update_one(
                        {"id": sale.id},
                        {"$set": {"afip_estado": "contingencia", "afip_error": str(afip_err)}}
                    )
                    sale.afip_estado = "contingencia"
                    sale.afip_error  = str(afip_err)

    return sale

@api_router.put("/sales/{sale_id}", response_model=Sale)
async def update_sale(sale_id: str, sale_data: SaleCreate, user: User = Depends(get_current_user)):
    original_sale = await db.sales.find_one({"id": sale_id, "empresa_id": user.empresa_id})
    if not original_sale:
        raise HTTPException(status_code=404, detail="Venta no encontrada")
    if original_sale.get('estado') == 'cancelado':
        raise HTTPException(status_code=400, detail="No se puede modificar una venta cancelada")

    config = await db.configuration.find_one({"empresa_id": user.empresa_id})
    tax_rate = config['tax_rate'] if config else 0.12
    auto_update_inventory = config.get('auto_update_inventory', True) if config else True
    allow_negative_stock = config.get('allow_negative_stock', False) if config else False

    # Restore stock from original items
    if auto_update_inventory:
        for orig_item in original_sale.get('items', []):
            prod_id = orig_item['producto_id']
            cantidad = orig_item['cantidad']
            global_prod = await db.products.find_one({"id": prod_id, "empresa_id": user.empresa_id})
            if not global_prod:
                continue
            control_stock = global_prod.get('control_stock', True)
            if not control_stock:
                continue
            product_kind = global_prod.get('kind', 'normal')
            if product_kind == 'combo':
                orig_components_deducted = orig_item.get('combo_components_deducted') or {}
                for ci in global_prod.get('combo_items', []):
                    comp = await db.products.find_one({"id": ci['product_id'], "empresa_id": user.empresa_id})
                    if not comp or not comp.get('control_stock', True):
                        continue
                    if orig_components_deducted.get(ci['product_id'], True) is False:
                        continue  # nunca se descontó (venta sin stock suficiente, permitida)
                    comp_cantidad = ci['cantidad'] * cantidad
                    restored = False
                    if user.branch_id:
                        comp_bp = await db.branch_products.find_one({"product_id": ci['product_id'], "branch_id": user.branch_id, "empresa_id": user.empresa_id})
                        if comp_bp:
                            await db.branch_products.update_one({"product_id": ci['product_id'], "branch_id": user.branch_id, "empresa_id": user.empresa_id}, {"$inc": {"stock": int(comp_cantidad)}})
                            restored = True
                    if not restored:
                        await db.products.update_one({"id": ci['product_id'], "empresa_id": user.empresa_id}, {"$inc": {"stock": int(comp_cantidad)}})
            else:
                if orig_item.get('stock_deducted', True) is False:
                    continue  # nunca se descontó (venta sin stock suficiente, permitida)
                restored = False
                if user.branch_id:
                    bp = await db.branch_products.find_one({"product_id": prod_id, "branch_id": user.branch_id, "empresa_id": user.empresa_id, "activo": True})
                    if bp:
                        await db.branch_products.update_one({"product_id": prod_id, "branch_id": user.branch_id, "empresa_id": user.empresa_id}, {"$inc": {"stock": int(cantidad)}})
                        restored = True
                if not restored:
                    await db.products.update_one({"id": prod_id, "empresa_id": user.empresa_id}, {"$inc": {"stock": int(cantidad)}})

    # Process new items (same validation + stock deduction as create_sale)
    total_amount = 0          # neto (con descuento por ítem aplicado)
    total_bruto = 0           # sin descuento por ítem
    validated_items = []
    for item in sale_data.items:
        precio_unitario = None
        costo_unitario = None
        product_nombre = None
        global_product = await db.products.find_one({"id": item.producto_id, "empresa_id": user.empresa_id, "activo": True})
        if not global_product:
            raise HTTPException(status_code=400, detail="Producto no encontrado")
        product_kind = global_product.get('kind', 'normal')
        control_stock = global_product.get('control_stock', True)
        manage_stock = control_stock and auto_update_inventory

        if product_kind == 'combo':
            if user.branch_id:
                branch_product = await db.branch_products.find_one({"product_id": item.producto_id, "branch_id": user.branch_id, "empresa_id": user.empresa_id, "activo": True})
                if branch_product:
                    precio_unitario = branch_product.get('precio_por_peso') or branch_product['precio']
                    costo_unitario = branch_product.get('costo')
            if precio_unitario is None:
                precio_unitario = global_product.get('precio_por_peso') or global_product['precio']
            product_nombre = global_product['nombre']
            combo_components_deducted = {}
            for ci in global_product.get('combo_items', []):
                comp = await db.products.find_one({"id": ci['product_id'], "empresa_id": user.empresa_id})
                comp_control = comp.get('control_stock', True) if comp else False
                if not comp or not comp_control or not auto_update_inventory:
                    continue
                comp_cantidad = ci['cantidad'] * item.cantidad
                deducted = False
                comp_stock_ok = True
                if user.branch_id:
                    comp_bp = await db.branch_products.find_one({"product_id": ci['product_id'], "branch_id": user.branch_id, "empresa_id": user.empresa_id, "activo": True})
                    if comp_bp:
                        if comp_bp.get('stock', 0) < comp_cantidad:
                            if not allow_negative_stock:
                                raise HTTPException(status_code=400, detail=f"Stock insuficiente para {comp['nombre']}")
                            comp_stock_ok = False
                        else:
                            await db.branch_products.update_one({"product_id": ci['product_id'], "branch_id": user.branch_id, "empresa_id": user.empresa_id}, {"$inc": {"stock": -int(comp_cantidad)}})
                        deducted = True
                if not deducted:
                    if comp.get('stock', 0) < comp_cantidad:
                        if not allow_negative_stock:
                            raise HTTPException(status_code=400, detail=f"Stock insuficiente para {comp['nombre']}")
                        comp_stock_ok = False
                    else:
                        await db.products.update_one({"id": ci['product_id'], "empresa_id": user.empresa_id}, {"$inc": {"stock": -int(comp_cantidad)}})
                combo_components_deducted[ci['product_id']] = comp_stock_ok
        else:
            stock_deducted = True
            if user.branch_id:
                branch_product = await db.branch_products.find_one({"product_id": item.producto_id, "branch_id": user.branch_id, "empresa_id": user.empresa_id, "activo": True})
                if branch_product:
                    insuficiente = manage_stock and branch_product.get('stock', 0) < item.cantidad
                    if insuficiente and not allow_negative_stock:
                        raise HTTPException(status_code=400, detail=f"Stock insuficiente para {global_product['nombre']}")
                    precio_unitario = branch_product.get('precio_por_peso') or branch_product.get('precio')
                    costo_unitario = branch_product.get('costo')
                    if manage_stock:
                        if insuficiente:
                            stock_deducted = False
                        else:
                            await db.branch_products.update_one({"product_id": item.producto_id, "branch_id": user.branch_id, "empresa_id": user.empresa_id}, {"$inc": {"stock": -int(item.cantidad)}})
                    product_nombre = global_product['nombre']
            if precio_unitario is None:
                insuficiente = manage_stock and global_product.get('stock', 0) < item.cantidad
                if insuficiente and not allow_negative_stock:
                    raise HTTPException(status_code=400, detail=f"Stock insuficiente para {global_product['nombre']}")
                precio_unitario = global_product.get('precio_por_peso') or global_product.get('precio')
                product_nombre = global_product['nombre']
                if manage_stock:
                    if insuficiente:
                        stock_deducted = False
                    else:
                        await db.products.update_one({"id": item.producto_id, "empresa_id": user.empresa_id}, {"$inc": {"stock": -int(item.cantidad)}})

        if costo_unitario is None:
            costo_unitario = global_product.get('costo')

        if precio_unitario is None:
            raise HTTPException(status_code=400, detail=f"No se pudo determinar el precio para {product_nombre or item.producto_id}")
        descuento_pct = item.descuento or 0.0
        precio_neto = precio_unitario * (1 - descuento_pct / 100.0) if descuento_pct else precio_unitario
        subtotal_item = item.cantidad * precio_neto
        validated_items.append(SaleItem(
            producto_id=item.producto_id,
            nombre=product_nombre,
            cantidad=item.cantidad,
            precio_unitario=precio_neto,
            precio_unitario_bruto=precio_unitario if descuento_pct else None,
            costo_unitario=costo_unitario,
            subtotal=subtotal_item,
            descuento=descuento_pct,
            stock_deducted=None if product_kind == 'combo' else stock_deducted,
            combo_components_deducted=combo_components_deducted if product_kind == 'combo' else None,
        ))
        total_amount += subtotal_item
        total_bruto += item.cantidad * precio_unitario

    # Recalculate totals (total_amount ya viene neto de descuentos por ítem)
    subtotal = total_amount
    descuento_items = round(total_bruto - total_amount, 2)
    impuestos = total_amount * tax_rate
    base_total = total_amount * (1 + tax_rate)
    adjustments = (config.get('payment_method_adjustments') or {}) if config else {}
    descuento = sale_data.descuento or 0.0
    impuestos_extra_total = sale_data.impuestos_extra_total or 0.0
    if sale_data.pagos and len(sale_data.pagos) > 1:
        adjustment_amount = 0
    else:
        adjustment_pct = adjustments.get(sale_data.metodo_pago.value, 0.0)
        adjustment_amount = base_total * (adjustment_pct / 100.0)
    total = base_total + adjustment_amount - descuento + impuestos_extra_total

    # Update the sale
    old_total = original_sale.get('total', 0)
    update_fields = {
        "items": [i.dict() for i in validated_items],
        "subtotal": subtotal,
        "impuestos": impuestos,
        "total": total,
        "metodo_pago": sale_data.metodo_pago.value,
        "pagos": [p.dict() for p in sale_data.pagos] if (sale_data.pagos and len(sale_data.pagos) > 1) else None,
        "cliente_id": sale_data.cliente_id,
        "descuento": descuento,
        "descuento_items": descuento_items,
        "impuestos_extra_total": impuestos_extra_total,
        "condicion_iva_receptor": sale_data.condicion_iva_receptor,
        "observaciones_comprobante": sale_data.observaciones_comprobante,
        "vendido_pedidosya": sale_data.vendido_pedidosya or False,
        "fecha_modificacion": datetime.now(timezone.utc).isoformat(),
    }
    await db.sales.update_one({"id": sale_id}, {"$set": update_fields})

    # Adjust cash session total and the corresponding movement record
    diff = total - old_total
    if diff != 0:
        await db.cash_sessions.update_one({"id": original_sale['session_id']}, {"$inc": {"monto_ventas": diff}})
        await db.cash_movements.update_one(
            {"venta_id": sale_id, "empresa_id": user.empresa_id, "tipo": MovementType.VENTA.value},
            {"$inc": {"monto": diff}}
        )

    updated = await db.sales.find_one({"id": sale_id})
    return Sale(**updated)


@api_router.get("/sales", response_model=List[Sale])
async def get_sales(
    customer_id: Optional[str] = None,
    for_report: bool = False,
    fecha_desde: Optional[str] = None,
    fecha_hasta: Optional[str] = None,
    user: User = Depends(get_current_user)
):
    query: dict = {"empresa_id": user.empresa_id}
    if user.branch_id and user.rol not in [UserRole.ADMIN, UserRole.SUPERVISOR]:
        query["branch_id"] = user.branch_id
    if user.rol == UserRole.CAJERO:
        query["cajero_id"] = user.id
    if customer_id:
        query["cliente_id"] = customer_id
    if for_report and user.rol in [UserRole.ADMIN, UserRole.SUPERVISOR]:
        # Antes traía TODO el historial de ventas de la empresa (documento completo:
        # items, AFIP, pagos) en una sola respuesta apenas se abría Reportes > Ventas,
        # lo que tumbaba la instancia por memoria. Ahora se acota por rango de fechas
        # (como el resto de los reportes); si no llega rango (ej. filtro "Todas"), se
        # topea la cantidad de filas en vez de traer todo.
        if fecha_desde and fecha_hasta:
            AR_TZ = timezone(timedelta(hours=-3))
            desde_local = datetime.strptime(fecha_desde, "%Y-%m-%d").replace(hour=0, minute=0, second=0, tzinfo=AR_TZ)
            hasta_local = datetime.strptime(fecha_hasta, "%Y-%m-%d").replace(hour=23, minute=59, second=59, tzinfo=AR_TZ)
            _validar_rango_fechas(desde_local, hasta_local)
            query["fecha"] = {"$gte": desde_local.astimezone(timezone.utc), "$lte": hasta_local.astimezone(timezone.utc)}
            limit = None
        else:
            limit = 5000
    else:
        limit = 500 if customer_id else (100 if user.rol == UserRole.CAJERO else 1000)
    sales = await db.sales.find(query).sort("fecha", -1).to_list(limit)

    result = []
    for sale in sales:
        try:
            result.append(Sale(**sale))
        except Exception as e:
            logger.warning(f"Skipping invalid sale {sale.get('id')}: {e}")
    return result

@api_router.get("/sales/{sale_id}", response_model=Sale)
async def get_sale(sale_id: str, user: User = Depends(get_current_user)):
    sale = await db.sales.find_one({"id": sale_id, "empresa_id": user.empresa_id})
    if not sale:
        raise HTTPException(status_code=404, detail="Venta no encontrada")
    return Sale(**sale)

@api_router.get("/returns", response_model=List[SaleReturn])
async def get_all_returns(user: User = Depends(get_current_user)):
    returns = await db.sale_returns.find({"empresa_id": user.empresa_id}).sort("fecha", -1).to_list(10000)
    return [SaleReturn(**r) for r in returns]

@api_router.get("/sales/{sale_id}/returns", response_model=List[SaleReturn])
async def get_sale_returns(sale_id: str, user: User = Depends(get_current_user)):
    returns = await db.sale_returns.find({"sale_id": sale_id, "empresa_id": user.empresa_id}).sort("fecha", -1).to_list(100)
    return [SaleReturn(**r) for r in returns]

@api_router.get("/credit-notes", response_model=List[CreditNote])
async def get_all_credit_notes(user: User = Depends(get_current_user)):
    notes = await db.credit_notes.find({"empresa_id": user.empresa_id}).sort("fecha", -1).to_list(10000)
    return [CreditNote(**n) for n in notes]

@api_router.get("/sales/{sale_id}/credit-notes", response_model=List[CreditNote])
async def get_sale_credit_notes(sale_id: str, user: User = Depends(get_current_user)):
    notes = await db.credit_notes.find({"sale_id": sale_id, "empresa_id": user.empresa_id}).sort("fecha", -1).to_list(100)
    return [CreditNote(**n) for n in notes]

@api_router.get("/reportes/margenes")
async def get_reporte_margenes(
    fecha_desde: str = Query(...),
    fecha_hasta: str = Query(...),
    branch_id: Optional[str] = Query(None),
    user: User = Depends(get_current_user)
):
    AR_TZ = timezone(timedelta(hours=-3))

    # Convertir fechas a rango UTC
    desde_local = datetime.strptime(fecha_desde, "%Y-%m-%d").replace(
        hour=0, minute=0, second=0, tzinfo=AR_TZ
    )
    hasta_local = datetime.strptime(fecha_hasta, "%Y-%m-%d").replace(
        hour=23, minute=59, second=59, tzinfo=AR_TZ
    )
    _validar_rango_fechas(desde_local, hasta_local, max_dias=366)
    desde_utc = desde_local.astimezone(timezone.utc)
    hasta_utc = hasta_local.astimezone(timezone.utc)

    filtro = {
        "empresa_id": user.empresa_id,
        "fecha": {"$gte": desde_utc, "$lte": hasta_utc},
        "estado": {"$ne": "cancelado"},
    }
    if branch_id and branch_id != "all":
        filtro["branch_id"] = branch_id

    # Antes: traía TODAS las ventas del rango completas (con items) a memoria y
    # hacía un loop en Python anidado por venta y por ítem (float(), armado de 4
    # diccionarios de agregación a mano) — el mismo anti-patrón, y el mismo costo,
    # que tenía /reportes/ventas. Ahora el cálculo por ítem lo hace Mongo; acá
    # solo se itera el resultado YA resumido por venta (liviano) para rearmar las
    # 4 agregaciones (por_fecha/por_dia_semana/por_sucursal/resumen) y la lista
    # por_venta, que la pantalla necesita completa (no paginada) para los modales
    # de detalle.
    #
    # El costo de branch_products (ítems sin costo_unitario propio guardado —
    # en la práctica, casi todos) NO va como $lookup dentro del pipeline
    # principal: probado contra datos reales, ese $lookup corrido por cada uno
    # de los ~31k ítems del mes tardaba 6s. En cambio se resuelve con UNA sola
    # query chica, agrupando primero los pares (producto, sucursal) realmente
    # usados (~2.3k en vez de 31k) y trayendo su costo actual de una vez.
    SUBTOTAL_VENTA_EXPR = {
        "$let": {
            "vars": {
                "s1": {"$ifNull": ["$items.subtotal", 0]},
                "s2": {"$ifNull": ["$items.total", 0]},
            },
            "in": {
                "$cond": [
                    {"$ne": ["$$s1", 0]}, "$$s1",
                    {"$cond": [
                        {"$ne": ["$$s2", 0]}, "$$s2",
                        {"$multiply": [{"$ifNull": ["$items.cantidad", 0]}, {"$ifNull": ["$items.precio_unitario", 0]}]},
                    ]},
                ]
            },
        }
    }
    margenes_pipeline = [
        {"$match": filtro},
        {"$addFields": {
            "fecha_dia": {"$dateToString": {"format": "%Y-%m-%d", "date": "$fecha", "timezone": "-03:00"}},
            # Mongo $dayOfWeek: domingo=1..sábado=7. Python weekday(): lunes=0..domingo=6.
            "dia_numero": {"$mod": [{"$add": [{"$dayOfWeek": {"date": "$fecha", "timezone": "-03:00"}}, 5]}, 7]},
        }},
        {"$unwind": {"path": "$items", "preserveNullAndEmptyArrays": True}},
        {"$addFields": {
            "_qty": {"$ifNull": ["$items.cantidad", 0]},
            "_subtotal_venta": SUBTOTAL_VENTA_EXPR,
            # $ifNull normaliza "campo ausente" a null explícito: comparar un
            # campo ausente con $eq/$ne contra null da siempre false en Mongo
            # (missing != null), así que sin este $ifNull la detección de
            # "sin costo" de más abajo nunca dispara.
            "_costo_unit": {"$ifNull": ["$items.costo_unitario", None]},
        }},
        {"$addFields": {
            "_subtotal_costo": {"$cond": [{"$ne": ["$_costo_unit", None]}, {"$multiply": ["$_qty", "$_costo_unit"]}, None]},
        }},
        {"$addFields": {
            "_item_margen": {"$cond": [{"$ne": ["$_subtotal_costo", None]}, {"$subtract": ["$_subtotal_venta", "$_subtotal_costo"]}, None]},
        }},
        {"$addFields": {
            "_item_margen_pct": {
                "$cond": [
                    {"$and": [{"$ne": ["$_subtotal_costo", None]}, {"$gt": ["$_subtotal_costo", 0]}]},
                    {"$multiply": [{"$divide": ["$_item_margen", "$_subtotal_costo"]}, 100]},
                    None,
                ]
            },
        }},
        {"$group": {
            "_id": "$id",
            "fecha": {"$first": "$fecha"},
            "fecha_dia": {"$first": "$fecha_dia"},
            "dia_numero": {"$first": "$dia_numero"},
            "branch_id": {"$first": "$branch_id"},
            "numero_factura": {"$first": "$numero_factura"},
            "sale_ventas": {"$sum": "$_subtotal_venta"},
            "sale_costo": {"$sum": {"$ifNull": ["$_subtotal_costo", 0]}},
            "items_detalle": {"$push": {
                "$cond": [
                    {"$eq": ["$items", None]},
                    "$$REMOVE",
                    {
                        "producto_id": "$items.producto_id",
                        "nombre": {"$ifNull": ["$items.nombre", ""]},
                        "cantidad": "$_qty",
                        "subtotal_venta": {"$round": ["$_subtotal_venta", 2]},
                        "subtotal_costo": {"$cond": [{"$ne": ["$_subtotal_costo", None]}, {"$round": ["$_subtotal_costo", 2]}, None]},
                        "margen": {"$cond": [{"$ne": ["$_item_margen", None]}, {"$round": ["$_item_margen", 2]}, None]},
                        "margen_pct": {"$cond": [{"$ne": ["$_item_margen_pct", None]}, {"$round": ["$_item_margen_pct", 2]}, None]},
                        "_sin_costo": {"$eq": ["$_costo_unit", None]},
                        "_venta_raw": "$_subtotal_venta",
                    },
                ]
            }},
        }},
        {"$addFields": {
            "sale_margen": {"$subtract": ["$sale_ventas", "$sale_costo"]},
            "sale_margen_pct": {
                "$cond": [
                    {"$gt": ["$sale_costo", 0]},
                    {"$multiply": [{"$divide": [{"$subtract": ["$sale_ventas", "$sale_costo"]}, "$sale_costo"]}, 100]},
                    None,
                ]
            },
        }},
        {"$sort": {"fecha": 1}},
    ]

    # Costo actual de branch_products, para los ítems que no tienen
    # costo_unitario guardado. Primero se agrupan los pares (producto_id,
    # branch_id) realmente usados por los ítems faltantes de este rango —
    # muchos menos que la cantidad de ítems — y se resuelven con una sola
    # query $in, en vez de un $lookup corrido por cada ítem.
    faltantes_pipeline = [
        {"$match": filtro},
        {"$unwind": "$items"},
        {"$match": {"items.costo_unitario": None}},
        {"$group": {"_id": {"pid": "$items.producto_id", "bid": "$branch_id"}}},
    ]
    faltantes = await db.sales.aggregate(faltantes_pipeline).to_list(10000)
    costo_map: dict = {}
    if faltantes:
        product_ids = list({f["_id"]["pid"] for f in faltantes if f["_id"]["pid"]})
        branch_ids_needed = list({f["_id"]["bid"] for f in faltantes if f["_id"]["bid"]})
        bp_cursor = await db.branch_products.find(
            {"product_id": {"$in": product_ids}, "branch_id": {"$in": branch_ids_needed}, "empresa_id": user.empresa_id},
            {"product_id": 1, "branch_id": 1, "costo": 1}
        ).to_list(100000)
        costo_map = {(bp["product_id"], bp["branch_id"]): bp.get("costo") for bp in bp_cursor}

    # Cargar nombres de sucursales
    branches_list = await db.branches.find({"empresa_id": user.empresa_id}, {"id": 1, "nombre": 1}).to_list(1000)
    branch_name_map = {b["id"]: b["nombre"] for b in branches_list}

    DIAS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"]

    por_fecha: dict = {}
    por_dia_semana: dict = {}
    por_sucursal_agg: dict = {}
    por_venta_list = []
    total_ventas = 0.0
    total_costo = 0.0
    total_margen = 0.0
    num_ventas = 0

    async for s in db.sales.aggregate(margenes_pipeline, allowDiskUse=True):
        fecha_dia = s["fecha_dia"]
        dia_numero = s["dia_numero"]
        sale_ventas = float(s.get("sale_ventas") or 0)
        sale_costo = float(s.get("sale_costo") or 0)
        items_detalle = s.get("items_detalle", [])

        # Parche: ítems sin costo_unitario guardado, resueltos con el costo
        # actual de branch_products (costo_map, armado arriba para el conjunto
        # chico de productos/sucursales que realmente lo necesitan).
        branch_id_sale = s.get("branch_id")
        for it in items_detalle:
            sin_costo = it.pop("_sin_costo", False)
            venta_raw = it.pop("_venta_raw", it["subtotal_venta"])
            if sin_costo and costo_map:
                costo_unit = costo_map.get((it.get("producto_id"), branch_id_sale))
                if costo_unit is not None:
                    subtotal_costo = it["cantidad"] * costo_unit
                    margen = venta_raw - subtotal_costo
                    it["subtotal_costo"] = round(subtotal_costo, 2)
                    it["margen"] = round(margen, 2)
                    it["margen_pct"] = round(margen / subtotal_costo * 100, 2) if subtotal_costo > 0 else None
                    sale_costo += subtotal_costo
            it.pop("producto_id", None)

        sale_margen = sale_ventas - sale_costo
        sale_margen_pct = round(sale_margen / sale_costo * 100, 2) if sale_costo > 0 else None

        # Acumulado global
        total_ventas += sale_ventas
        total_costo += sale_costo
        total_margen += sale_margen
        num_ventas += 1

        # Por fecha
        if fecha_dia not in por_fecha:
            por_fecha[fecha_dia] = {"ventas_total": 0.0, "costo_total": 0.0, "margen_total": 0.0, "num_ventas": 0}
        por_fecha[fecha_dia]["ventas_total"] += sale_ventas
        por_fecha[fecha_dia]["costo_total"] += sale_costo
        por_fecha[fecha_dia]["margen_total"] += sale_margen
        por_fecha[fecha_dia]["num_ventas"] += 1

        # Por día de semana
        if dia_numero not in por_dia_semana:
            por_dia_semana[dia_numero] = {"dia_nombre": DIAS[dia_numero], "ventas_total": 0.0, "costo_total": 0.0, "margen_total": 0.0, "num_ventas": 0}
        por_dia_semana[dia_numero]["ventas_total"] += sale_ventas
        por_dia_semana[dia_numero]["costo_total"] += sale_costo
        por_dia_semana[dia_numero]["margen_total"] += sale_margen
        por_dia_semana[dia_numero]["num_ventas"] += 1

        # Por sucursal
        bid = s.get("branch_id") or "global"
        if bid not in por_sucursal_agg:
            por_sucursal_agg[bid] = {
                "branch_id": bid,
                "branch_nombre": branch_name_map.get(bid, "Sin sucursal"),
                "ventas_total": 0.0, "costo_total": 0.0, "margen_total": 0.0, "num_ventas": 0
            }
        por_sucursal_agg[bid]["ventas_total"] += sale_ventas
        por_sucursal_agg[bid]["costo_total"] += sale_costo
        por_sucursal_agg[bid]["margen_total"] += sale_margen
        por_sucursal_agg[bid]["num_ventas"] += 1

        # Por venta
        por_venta_list.append({
            "sale_id": s.get("_id"),
            "fecha": s["fecha"].isoformat() if hasattr(s.get("fecha"), "isoformat") else str(s.get("fecha")),
            "fecha_dia": fecha_dia,
            "dia_semana": dia_numero,
            "branch_id": s.get("branch_id"),
            "branch_nombre": branch_name_map.get(s.get("branch_id") or "", "Sin sucursal"),
            "numero_factura": s.get("numero_factura"),
            "ventas_total": round(sale_ventas, 2),
            "costo_total": round(sale_costo, 2),
            "margen_total": round(sale_margen, 2),
            "margen_pct": round(sale_margen_pct, 2) if sale_margen_pct is not None else None,
            "items": s.get("items_detalle", []),
        })

    def _pct(margen, costo):
        return round(margen / costo * 100, 2) if costo and costo > 0 else None

    margen_total_global = round(total_margen, 2)
    margen_pct_global = _pct(total_margen, total_costo)

    por_fecha_list = sorted([
        {
            "fecha": k,
            "ventas_total": round(v["ventas_total"], 2),
            "costo_total": round(v["costo_total"], 2),
            "margen_total": round(v["margen_total"], 2),
            "margen_pct": _pct(v["margen_total"], v["costo_total"]),
            "num_ventas": v["num_ventas"],
        }
        for k, v in por_fecha.items()
    ], key=lambda x: x["fecha"])

    por_dia_list = sorted([
        {
            "dia_numero": k,
            "dia_nombre": v["dia_nombre"],
            "ventas_total": round(v["ventas_total"], 2),
            "costo_total": round(v["costo_total"], 2),
            "margen_total": round(v["margen_total"], 2),
            "margen_pct": _pct(v["margen_total"], v["costo_total"]),
            "num_ventas": v["num_ventas"],
        }
        for k, v in por_dia_semana.items()
    ], key=lambda x: x["dia_numero"])

    por_sucursal_list = sorted([
        {
            **v,
            "ventas_total": round(v["ventas_total"], 2),
            "costo_total": round(v["costo_total"], 2),
            "margen_total": round(v["margen_total"], 2),
            "margen_pct": _pct(v["margen_total"], v["costo_total"]),
        }
        for v in por_sucursal_agg.values()
    ], key=lambda x: x["ventas_total"], reverse=True)

    resultado = {
        "resumen": {
            "ventas_total": round(total_ventas, 2),
            "costo_total": round(total_costo, 2),
            "margen_total": margen_total_global,
            "margen_pct": margen_pct_global,
            "num_ventas": num_ventas,
        },
        "por_fecha": por_fecha_list,
        "por_dia_semana": por_dia_list,
        "por_sucursal": por_sucursal_list,
        "por_venta": por_venta_list,
    }
    _trim_memory()
    return resultado

@api_router.get("/reportes/ingresos-egresos")
async def get_reporte_ingresos_egresos(
    fecha_desde: str = Query(...),
    fecha_hasta: str = Query(...),
    user: User = Depends(get_current_user)
):
    AR_TZ = timezone(timedelta(hours=-3))
    MESES_ES = {1:'Ene',2:'Feb',3:'Mar',4:'Abr',5:'May',6:'Jun',7:'Jul',8:'Ago',9:'Sep',10:'Oct',11:'Nov',12:'Dic'}

    desde_local = datetime.strptime(fecha_desde, "%Y-%m-%d").replace(hour=0, minute=0, second=0, tzinfo=AR_TZ)
    hasta_local = datetime.strptime(fecha_hasta, "%Y-%m-%d").replace(hour=23, minute=59, second=59, tzinfo=AR_TZ)
    # Reporte mensual: permitimos hasta ~1 año (vista anual), pero seguimos acotando
    # para que un rango sin fin no traiga toda la historia de ventas a memoria.
    _validar_rango_fechas(desde_local, hasta_local, max_dias=366)
    desde_utc = desde_local.astimezone(timezone.utc)
    hasta_utc = hasta_local.astimezone(timezone.utc)

    sales = await db.sales.find(
        {"empresa_id": user.empresa_id, "fecha": {"$gte": desde_utc, "$lte": hasta_utc}, "estado": {"$ne": "cancelado"}},
        {"fecha": 1, "total": 1}
    ).to_list(100000)

    compras = await db.compras.find(
        {"empresa_id": user.empresa_id, "fecha": {"$gte": desde_utc, "$lte": hasta_utc}},
        {"fecha": 1, "total": 1}
    ).to_list(100000)

    monthly: dict = {}

    def _get_key(fecha_raw):
        if isinstance(fecha_raw, str):
            fecha_raw = datetime.fromisoformat(fecha_raw.replace("Z", "+00:00"))
        if fecha_raw and fecha_raw.tzinfo is None:
            fecha_raw = fecha_raw.replace(tzinfo=timezone.utc)
        return fecha_raw.astimezone(AR_TZ).strftime("%Y-%m") if fecha_raw else None

    for s in sales:
        key = _get_key(s.get("fecha"))
        if not key:
            continue
        if key not in monthly:
            monthly[key] = {"ingresos": 0.0, "egresos": 0.0}
        monthly[key]["ingresos"] += s.get("total", 0)

    for c in compras:
        key = _get_key(c.get("fecha"))
        if not key:
            continue
        if key not in monthly:
            monthly[key] = {"ingresos": 0.0, "egresos": 0.0}
        monthly[key]["egresos"] += c.get("total", 0)

    # Rellenar todos los meses del rango aunque no tengan datos
    meses = []
    cur = desde_local.replace(day=1)
    end = hasta_local.replace(day=1)
    while cur <= end:
        key = cur.strftime("%Y-%m")
        label = f"{MESES_ES[cur.month]} {cur.year}"
        d = monthly.get(key, {"ingresos": 0.0, "egresos": 0.0})
        ingresos = round(d["ingresos"], 2)
        egresos = round(d["egresos"], 2)
        meses.append({"mes": key, "mes_label": label, "ingresos": ingresos, "egresos": egresos, "balance": round(ingresos - egresos, 2)})
        cur = cur.replace(month=cur.month % 12 + 1, year=cur.year + (1 if cur.month == 12 else 0))

    total_ingresos = round(sum(m["ingresos"] for m in meses), 2)
    total_egresos = round(sum(m["egresos"] for m in meses), 2)

    return {
        "meses": meses,
        "total_ingresos": total_ingresos,
        "total_egresos": total_egresos,
        "balance_total": round(total_ingresos - total_egresos, 2),
    }

@api_router.get("/reportes/productos-vendidos")
async def get_reporte_productos_vendidos(
    fecha_desde: str = Query(...),
    fecha_hasta: str = Query(...),
    branch_id: Optional[str] = Query(None),
    user: User = Depends(get_current_user)
):
    AR_TZ = timezone(timedelta(hours=-3))

    desde_local = datetime.strptime(fecha_desde, "%Y-%m-%d").replace(
        hour=0, minute=0, second=0, tzinfo=AR_TZ
    )
    hasta_local = datetime.strptime(fecha_hasta, "%Y-%m-%d").replace(
        hour=23, minute=59, second=59, tzinfo=AR_TZ
    )
    _validar_rango_fechas(desde_local, hasta_local, max_dias=366)
    desde_utc = desde_local.astimezone(timezone.utc)
    hasta_utc = hasta_local.astimezone(timezone.utc)

    filtro = {
        "empresa_id": user.empresa_id,
        "fecha": {"$gte": desde_utc, "$lte": hasta_utc},
        "estado": {"$ne": "cancelado"},
        "branch_id": {"$nin": ["global", "", None]},
    }
    if branch_id and branch_id != "all":
        filtro["branch_id"] = branch_id

    sales = await db.sales.find(
        filtro,
        {"items": 1, "branch_id": 1, "_id": 0}
    ).to_list(100000)

    products_cursor = await db.products.find(
        {"empresa_id": user.empresa_id},
        {"id": 1, "nombre": 1, "categoria_id": 1, "_id": 0}
    ).to_list(10000)
    product_map = {p["id"]: p for p in products_cursor}

    categories_cursor = await db.categories.find(
        {"empresa_id": user.empresa_id},
        {"id": 1, "nombre": 1, "_id": 0}
    ).to_list(1000)
    cat_map = {c["id"]: c["nombre"] for c in categories_cursor}

    branches_cursor = await db.branches.find(
        {"empresa_id": user.empresa_id},
        {"id": 1, "nombre": 1, "_id": 0}
    ).to_list(1000)
    branch_name_map = {b["id"]: b["nombre"] for b in branches_cursor}

    # Clave de agrupación: (nombre_normalizado, branch_id) para desagregar por sucursal
    # y fusionar productos duplicados con el mismo nombre dentro de la misma sucursal
    by_key: dict = {}
    for sale in sales:
        bid = sale.get("branch_id", "")
        branch_nombre = branch_name_map.get(bid, bid or "Sin sucursal")
        for item in sale.get("items", []):
            pid = item.get("producto_id", "")
            if not pid:
                continue
            prod_data = product_map.get(pid, {})
            nombre = (item.get("nombre") or prod_data.get("nombre", "Sin nombre")).strip()
            cantidad = float(item.get("cantidad", 0))
            subtotal = float(item.get("subtotal") or item.get("total") or 0)
            categoria_id = prod_data.get("categoria_id", "")
            categoria_nombre = cat_map.get(categoria_id, "Sin categoría") if categoria_id else "Sin categoría"

            key = (nombre.lower(), bid)
            if key not in by_key:
                by_key[key] = {
                    "nombre": nombre,
                    "branch_id": bid,
                    "branch_nombre": branch_nombre,
                    "categoria_id": categoria_id,
                    "categoria_nombre": categoria_nombre,
                    "cantidad_vendida": 0.0,
                    "total_recaudado": 0.0,
                    "num_ventas": 0,
                    "_product_ids": set(),
                }

            by_key[key]["cantidad_vendida"] += cantidad
            by_key[key]["total_recaudado"] += subtotal
            by_key[key]["num_ventas"] += 1
            by_key[key]["_product_ids"].add(pid)

    # Cargar stock actual desde branch_products
    all_pids = list({pid for entry in by_key.values() for pid in entry["_product_ids"]})
    all_bids = list({entry["branch_id"] for entry in by_key.values() if entry["branch_id"]})
    bp_cursor = await db.branch_products.find(
        {"product_id": {"$in": all_pids}, "branch_id": {"$in": all_bids}, "empresa_id": user.empresa_id},
        {"product_id": 1, "branch_id": 1, "stock": 1, "_id": 0}
    ).to_list(100000)
    # stock_map: (product_id, branch_id) -> stock
    stock_map = {(bp["product_id"], bp["branch_id"]): bp.get("stock", 0) for bp in bp_cursor}

    result = []
    for entry in by_key.values():
        qty = entry["cantidad_vendida"]
        total = entry["total_recaudado"]
        bid = entry["branch_id"]
        stock_actual = sum(stock_map.get((pid, bid), 0) for pid in entry["_product_ids"])
        entry["cantidad_vendida"] = round(qty, 2)
        entry["total_recaudado"] = round(total, 2)
        entry["precio_promedio"] = round(total / qty, 2) if qty > 0 else 0.0
        entry["stock_actual"] = stock_actual
        del entry["_product_ids"]
        result.append(entry)

    result.sort(key=lambda x: (x["nombre"].lower(), x["branch_nombre"]))
    del sales, bp_cursor, by_key
    _trim_memory()
    return result


@api_router.get("/reportes/productos-vendidos/movimientos")
async def get_movimientos_producto_vendido(
    producto_nombre: str = Query(...),
    fecha_desde: str = Query(...),
    fecha_hasta: str = Query(...),
    branch_id: Optional[str] = Query(None),
    user: User = Depends(get_current_user)
):
    """Ventas individuales de un único producto en el período, para el modal
    de movimientos (gráfico de evolución + detalle con acceso al ticket)."""
    AR_TZ = timezone(timedelta(hours=-3))

    desde_local = datetime.strptime(fecha_desde, "%Y-%m-%d").replace(
        hour=0, minute=0, second=0, tzinfo=AR_TZ
    )
    hasta_local = datetime.strptime(fecha_hasta, "%Y-%m-%d").replace(
        hour=23, minute=59, second=59, tzinfo=AR_TZ
    )
    _validar_rango_fechas(desde_local, hasta_local, max_dias=366)
    desde_utc = desde_local.astimezone(timezone.utc)
    hasta_utc = hasta_local.astimezone(timezone.utc)

    nombre = producto_nombre.strip()
    filtro = {
        "empresa_id": user.empresa_id,
        "fecha": {"$gte": desde_utc, "$lte": hasta_utc},
        "estado": {"$ne": "cancelado"},
        "branch_id": {"$nin": ["global", "", None]},
        "items.nombre": {"$regex": f"^{re.escape(nombre)}$", "$options": "i"},
    }
    if branch_id and branch_id != "all":
        filtro["branch_id"] = branch_id

    sales = await db.sales.find(filtro).sort("fecha", 1).to_list(20000)

    branches_cursor = await db.branches.find(
        {"empresa_id": user.empresa_id}, {"id": 1, "nombre": 1, "_id": 0}
    ).to_list(1000)
    branch_name_map = {b["id"]: b["nombre"] for b in branches_cursor}

    nombre_lower = nombre.lower()
    result = []
    for sale in sales:
        cantidad = 0.0
        subtotal = 0.0
        for item in sale.get("items", []):
            if (item.get("nombre") or "").strip().lower() == nombre_lower:
                cantidad += float(item.get("cantidad", 0))
                subtotal += float(item.get("subtotal") or item.get("total") or 0)
        if cantidad <= 0:
            continue
        try:
            sale_dict = Sale(**sale).dict()
        except Exception as e:
            logger.warning(f"Skipping invalid sale {sale.get('id')} en movimientos de producto: {e}")
            continue
        sale_dict["cantidad_producto"] = round(cantidad, 2)
        sale_dict["subtotal_producto"] = round(subtotal, 2)
        sale_dict["branch_nombre"] = branch_name_map.get(sale_dict.get("branch_id"), sale_dict.get("branch_id") or "Sin sucursal")
        result.append(sale_dict)

    del sales
    _trim_memory()
    return result


@api_router.get("/reportes/ventas")
async def get_reporte_ventas(
    fecha_desde: str = Query(...),
    fecha_hasta: str = Query(...),
    branch_id: Optional[str] = Query(None),
    cajero_id: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    canal: Optional[str] = Query(None, description="'local' | 'pedidosya' — sin filtrar si se omite"),
    page: int = Query(1, ge=1),
    per_page: int = Query(20, ge=1, le=5000),  # el tope alto es para el export (todo el rango, no paginado)
    user: User = Depends(get_current_user),
):
    """Reemplaza a /sales?for_report=true, que traía TODO el historial de ventas
    (documento completo: items, AFIP, pagos) a memoria de una sola vez y tumbaba
    la instancia apenas se abría Reportes > Ventas. Acá:
      - Totales/gráfico diario/top productos/métodos de pago se calculan con un
        aggregate() de Mongo ($lookup + $facet): el servidor de base de datos
        agrupa y neta devoluciones, el backend solo recibe los totales ya
        agregados (no los documentos completos de cada venta).
      - La tabla solo trae la página pedida, con el detalle completo de esas
        ventas nomás.
    """
    AR_TZ = timezone(timedelta(hours=-3))
    desde_local = datetime.strptime(fecha_desde, "%Y-%m-%d").replace(hour=0, minute=0, second=0, tzinfo=AR_TZ)
    hasta_local = datetime.strptime(fecha_hasta, "%Y-%m-%d").replace(hour=23, minute=59, second=59, tzinfo=AR_TZ)
    # A diferencia de márgenes/productos-vendidos (92 días), acá permitimos hasta un
    # año: el cálculo de stats/gráfico es streaming (no materializa la lista completa),
    # así que el costo de un rango largo es acotado y predecible, no una explosión de RAM.
    _validar_rango_fechas(desde_local, hasta_local, max_dias=366)
    desde_utc = desde_local.astimezone(timezone.utc)
    hasta_utc = hasta_local.astimezone(timezone.utc)

    query: dict = {
        "empresa_id": user.empresa_id,
        "fecha": {"$gte": desde_utc, "$lte": hasta_utc},
    }
    if user.rol == UserRole.CAJERO:
        query["cajero_id"] = user.id
        if user.branch_id:
            query["branch_id"] = user.branch_id
    else:
        if branch_id and branch_id != "all":
            query["branch_id"] = branch_id
        if cajero_id and cajero_id != "all":
            query["cajero_id"] = cajero_id
    if canal == "pedidosya":
        query["vendido_pedidosya"] = True
    elif canal == "local":
        query["vendido_pedidosya"] = {"$ne": True}
    if search and search.strip():
        term = re.escape(search.strip())
        query["$or"] = [
            {"numero_factura": {"$regex": term, "$options": "i"}},
            {"items.nombre": {"$regex": term, "$options": "i"}},
        ]

    # --- Paso 1: stats/gráfico/top productos vía agregación en MongoDB, en bruto (sin netear) ---
    # Nota de la vuelta anterior: netear devoluciones con un $lookup sale_id->sales
    # corrido una vez POR VENTA (15k+ lookups) seguía siendo lento (~27s) aunque ya
    # no hubiera loop en Python, porque casi ninguna venta tiene devolución: la
    # inmensa mayoría de esos lookups no encuentran nada. Ahora el join va al revés:
    # arrancamos desde `sale_returns` (que es chiquito, acá 73 devoluciones contra
    # 27k ventas) y lo unimos hacia la venta dueña — O(devoluciones), no O(ventas).
    sales_pipeline = [
        {"$match": query},
        {"$addFields": {
            "_pagos_count": {"$size": {"$ifNull": ["$pagos", []]}},
            "day_key": {"$dateToString": {"format": "%Y-%m-%d", "date": "$fecha", "timezone": "-03:00"}},
        }},
        {"$facet": {
            "overall": [{"$group": {
                "_id": None,
                "totalSales": {"$sum": 1},
                "totalRevenue": {"$sum": "$total"},
                "totalPedidosya": {"$sum": {"$cond": ["$vendido_pedidosya", 1, 0]}},
                "totalPedidosyaRevenue": {"$sum": {"$cond": ["$vendido_pedidosya", "$total", 0]}},
            }}],
            "branch": [{"$group": {
                "_id": {"$ifNull": ["$branch_id", "global"]},
                "count": {"$sum": 1},
                "total": {"$sum": "$total"},
            }}],
            "daily": [{"$group": {
                "_id": "$day_key", "total": {"$sum": "$total"}, "count": {"$sum": 1},
            }}],
            "paymentSingle": [
                {"$match": {"_pagos_count": {"$lte": 1}}},
                {"$group": {"_id": "$metodo_pago", "count": {"$sum": 1}, "total": {"$sum": "$total"}}},
            ],
            "paymentMulti": [
                {"$match": {"_pagos_count": {"$gt": 1}}},
                {"$project": {"total": 1, "pagos": 1, "totalPagos": {"$sum": "$pagos.monto"}}},
                {"$unwind": "$pagos"},
                {"$project": {
                    "metodo": "$pagos.metodo",
                    "share": {
                        "$cond": [
                            {"$gt": ["$totalPagos", 0]},
                            {"$multiply": [{"$divide": ["$pagos.monto", "$totalPagos"]}, "$total"]},
                            0,
                        ]
                    },
                }},
                {"$group": {"_id": "$metodo", "count": {"$sum": 1}, "total": {"$sum": "$share"}}},
            ],
            "productsGross": [
                {"$match": {"estado": {"$ne": "cancelado"}}},
                {"$unwind": "$items"},
                {"$group": {
                    "_id": "$items.producto_id",
                    "nombre": {"$first": "$items.nombre"},
                    "cantidad": {"$sum": "$items.cantidad"},
                    "total": {"$sum": {"$multiply": ["$items.cantidad", "$items.precio_unitario"]}},
                }},
            ],
        }},
    ]
    agg_result = await db.sales.aggregate(sales_pipeline, allowDiskUse=True).to_list(1)
    facets = agg_result[0] if agg_result else {}

    overall = (facets.get("overall") or [{}])[0]
    total_sales = overall.get("totalSales", 0)
    total_revenue = float(overall.get("totalRevenue", 0.0))
    pedidosya_revenue = float(overall.get("totalPedidosyaRevenue", 0.0))

    branch_stats: dict = {}
    for b in facets.get("branch", []):
        bkey = b["_id"] or "global"
        branch_stats[bkey] = {"count": b.get("count", 0), "total": float(b.get("total", 0.0))}

    payment_methods: dict = {}
    for grp in (facets.get("paymentSingle", []), facets.get("paymentMulti", [])):
        for p in grp:
            key = p["_id"]
            pm = payment_methods.setdefault(key, {"count": 0, "total": 0.0})
            pm["count"] += p.get("count", 0)
            pm["total"] += float(p.get("total", 0.0))

    daily: dict = {
        d["_id"]: {"total": float(d.get("total", 0.0)), "count": d.get("count", 0)}
        for d in facets.get("daily", []) if d.get("_id")
    }

    product_totals: dict = {}
    for p in facets.get("productsGross", []):
        pkey = p["_id"]
        if not pkey:
            continue
        product_totals[pkey] = {
            "nombre": p.get("nombre") or pkey,
            "cantidad": float(p.get("cantidad", 0.0)),
            "total": float(p.get("total", 0.0)),
        }

    # --- Paso 2: netear todo lo anterior contra las devoluciones del rango ---
    # Se arranca desde `sale_returns` (chico) y se une hacia `sales` (el lado grande),
    # reaplicando el mismo filtro del reporte sobre la venta ya unida — así no hace
    # falta la lista de IDs de venta para acotar la búsqueda.
    prefixed_query = _prefix_query_fields(query, "_sale")
    returns_join = [
        {"$lookup": {"from": "sales", "localField": "sale_id", "foreignField": "id", "as": "_sale"}},
        {"$unwind": "$_sale"},
        {"$match": prefixed_query},
    ]

    returns_correction_pipeline = [
        {"$match": {"empresa_id": user.empresa_id}},
        *returns_join,
        {"$addFields": {"_sale.day_key": {"$dateToString": {"format": "%Y-%m-%d", "date": "$_sale.fecha", "timezone": "-03:00"}}}},
        {"$group": {
            "_id": "$sale_id",
            "returnsTotal": {"$sum": "$total"},
            "saleTotal": {"$first": "$_sale.total"},
            "dayKey": {"$first": "$_sale.day_key"},
            "metodoPago": {"$first": "$_sale.metodo_pago"},
            "pagos": {"$first": "$_sale.pagos"},
            "vendidoPedidosya": {"$first": "$_sale.vendido_pedidosya"},
        }},
    ]
    async for corr in db.sale_returns.aggregate(returns_correction_pipeline):
        gross = float(corr.get("saleTotal") or 0)
        returns_total = float(corr.get("returnsTotal") or 0)
        delta = max(0.0, gross - returns_total) - gross  # <= 0

        total_revenue += delta
        if corr.get("vendidoPedidosya"):
            pedidosya_revenue += delta

        day_key = corr.get("dayKey")
        if day_key and day_key in daily:
            daily[day_key]["total"] += delta

        pagos = corr.get("pagos") or []
        if len(pagos) > 1:
            total_pagos = sum(p.get("monto", 0) for p in pagos)
            for p in pagos:
                key = p.get("metodo")
                if key in payment_methods and total_pagos > 0:
                    payment_methods[key]["total"] += (p.get("monto", 0) / total_pagos) * delta
        else:
            key = corr.get("metodoPago")
            if key in payment_methods:
                payment_methods[key]["total"] += delta

    pedidosya_sales = overall.get("totalPedidosya", 0)
    average_sale = (total_revenue / total_sales) if total_sales else 0.0

    for bs in branch_stats.values():
        bs["total"] = round(bs["total"], 2)
    for pm in payment_methods.values():
        pm["total"] = round(pm["total"], 2)
    daily_list = sorted([
        {"key": k, "fecha": f"{k[8:10]}/{k[5:7]}", "total": round(v["total"], 2), "count": v["count"]}
        for k, v in daily.items()
    ], key=lambda x: x["key"])

    returns_products_pipeline = [
        {"$match": {"empresa_id": user.empresa_id}},
        *returns_join,
        {"$unwind": "$items"},
        {"$group": {
            "_id": "$items.producto_id",
            "cantidad": {"$sum": "$items.cantidad"},
            "total": {"$sum": {"$multiply": ["$items.cantidad", "$items.precio_unitario"]}},
        }},
    ]
    async for r in db.sale_returns.aggregate(returns_products_pipeline):
        pkey = r["_id"]
        if pkey in product_totals:
            product_totals[pkey]["cantidad"] -= float(r.get("cantidad", 0.0))
            product_totals[pkey]["total"] -= float(r.get("total", 0.0))

    branches_list = await db.branches.find({"empresa_id": user.empresa_id}, {"id": 1, "nombre": 1}).to_list(1000)
    branch_name_map = {b["id"]: b["nombre"] for b in branches_list}
    for bkey, bs in branch_stats.items():
        bs["nombre"] = branch_name_map.get(bkey, "Sin sucursal" if bkey == "global" else bkey)

    top_products = sorted(
        [{"nombre": p["nombre"], "cantidad": round(p["cantidad"], 2), "total": round(p["total"], 2)}
         for p in product_totals.values() if p["cantidad"] > 0],
        key=lambda x: x["cantidad"], reverse=True
    )[:5]
    for p in top_products:
        if len(p["nombre"]) > 20:
            p["nombre"] = p["nombre"][:18] + "…"

    # --- Paso 3: página de detalle completo para la tabla ---
    raw_page = await db.sales.find(query).sort("fecha", -1).skip((page - 1) * per_page).limit(per_page).to_list(per_page)
    page_sale_ids = [s.get("id") for s in raw_page if s.get("id")]
    page_returns_by_sale: dict = {}
    if page_sale_ids:
        async for r in db.sale_returns.find(
            {"sale_id": {"$in": page_sale_ids}, "empresa_id": user.empresa_id},
            {"sale_id": 1, "total": 1},
        ):
            rid = r.get("sale_id")
            page_returns_by_sale[rid] = page_returns_by_sale.get(rid, 0.0) + float(r.get("total") or 0)

    items = []
    for sale in raw_page:
        try:
            sale_obj = Sale(**sale)
        except Exception as e:
            logger.warning(f"Skipping invalid sale {sale.get('id')} in reporte de ventas: {e}")
            continue
        item = sale_obj.dict()
        item["net_total"] = round(max(0.0, sale_obj.total - page_returns_by_sale.get(sale_obj.id, 0.0)), 2)
        items.append(item)

    # --- Notas de crédito de las ventas del rango filtrado (sección de la tabla) ---
    # Mismo truco: se arranca desde credit_notes (chico, tiene "sale_id" igual que
    # sale_returns) y se une hacia la venta dueña, en vez de pedirle a Mongo un $in
    # con los IDs de hasta miles de ventas.
    credit_notes: list = []
    credit_notes_pipeline = [
        {"$match": {"empresa_id": user.empresa_id}},
        *returns_join,
    ]
    async for cn in db.credit_notes.aggregate(credit_notes_pipeline):
        cn.pop("_sale", None)
        try:
            credit_notes.append(CreditNote(**cn).dict())
        except Exception:
            continue

    del product_totals
    _trim_memory()

    return {
        "items": items,
        "total": total_sales,
        "page": page,
        "per_page": per_page,
        "stats": {
            "totalSales": total_sales,
            "totalRevenue": round(total_revenue, 2),
            "averageSale": round(average_sale, 2),
            "paymentMethods": payment_methods,
            "branchStats": branch_stats,
            "totalPedidosya": pedidosya_sales,
            "totalPedidosyaRevenue": round(pedidosya_revenue, 2),
        },
        "daily": daily_list,
        "topProducts": top_products,
        "creditNotes": credit_notes,
    }


@api_router.post("/sales/{sale_id}/return")
async def create_sale_return(sale_id: str, return_data: ReturnCreate, user: User = Depends(get_current_user)):
    sale = await db.sales.find_one({"id": sale_id, "empresa_id": user.empresa_id})
    if not sale:
        raise HTTPException(status_code=404, detail="Venta no encontrada")
    sale_obj = Sale(**sale)

    if sale_obj.estado == "cancelado":
        raise HTTPException(status_code=400, detail="Esta venta ya fue cancelada completamente")

    # Quantities already returned for this sale
    existing_returns = await db.sale_returns.find({"sale_id": sale_id}).to_list(100)
    returned_qty = {}
    for ret in existing_returns:
        for item in ret["items"]:
            pid = item["producto_id"]
            returned_qty[pid] = returned_qty.get(pid, 0) + item["cantidad"]

    sale_items_map = {item.producto_id: item for item in sale_obj.items}
    return_items = []
    total_return = 0.0

    for ri in return_data.items:
        if ri.cantidad <= 0:
            continue
        original = sale_items_map.get(ri.producto_id)
        if not original:
            raise HTTPException(status_code=400, detail=f"Producto no encontrado en la venta")
        available = original.cantidad - returned_qty.get(ri.producto_id, 0)
        if ri.cantidad > available:
            prod = await db.products.find_one({"id": ri.producto_id})
            name = prod["nombre"] if prod else ri.producto_id
            raise HTTPException(status_code=400, detail=f"Solo quedan {available} unidades disponibles para devolver de '{name}'")
        subtotal = ri.cantidad * original.precio_unitario
        total_return += subtotal
        return_items.append(SaleItem(
            producto_id=ri.producto_id,
            nombre=original.nombre,
            cantidad=ri.cantidad,
            precio_unitario=original.precio_unitario,
            subtotal=subtotal
        ))

    if not return_items:
        raise HTTPException(status_code=400, detail="Debe seleccionar al menos un producto para devolver")

    # Restore stock (only for products with control_stock enabled)
    for item in return_items:
        gp = await db.products.find_one({"id": item.producto_id, "empresa_id": user.empresa_id})
        if not gp or not gp.get("control_stock", True):
            continue
        await db.products.update_one(
            {"id": item.producto_id, "empresa_id": user.empresa_id},
            {"$inc": {"stock": int(item.cantidad)}}
        )
        if sale_obj.branch_id and sale_obj.branch_id != "global":
            await db.branch_products.update_one(
                {"product_id": item.producto_id, "branch_id": sale_obj.branch_id, "empresa_id": user.empresa_id},
                {"$inc": {"stock": int(item.cantidad)}}
            )

    # Generate return number
    count = await db.sale_returns.count_documents({"empresa_id": user.empresa_id})
    numero_devolucion = f"DEV-{str(count + 1).zfill(6)}"

    sale_return = SaleReturn(
        empresa_id=user.empresa_id,
        sale_id=sale_id,
        cajero_id=user.id,
        items=return_items,
        total=total_return,
        motivo=return_data.motivo,
        numero_devolucion=numero_devolucion
    )
    await db.sale_returns.insert_one(sale_return.dict())

    # Update sale estado
    new_returned = dict(returned_qty)
    for item in return_items:
        new_returned[item.producto_id] = new_returned.get(item.producto_id, 0) + item.cantidad
    fully_returned = all(new_returned.get(si.producto_id, 0) >= si.cantidad for si in sale_obj.items)
    new_estado = "cancelado" if fully_returned else "devolucion_parcial"
    await db.sales.update_one({"id": sale_id}, {"$set": {"estado": new_estado}})

    # Create credit note
    cn_count = await db.credit_notes.count_documents({"empresa_id": user.empresa_id})
    numero_nota_credito = f"NC-{str(cn_count + 1).zfill(6)}"
    credit_note = CreditNote(
        empresa_id=user.empresa_id,
        sale_id=sale_id,
        return_id=sale_return.id,
        cajero_id=user.id,
        numero_nota_credito=numero_nota_credito,
        numero_factura_original=sale_obj.numero_factura,
        items=return_items,
        total=total_return,
        motivo=return_data.motivo,
        tipo="total" if fully_returned else "parcial"
    )
    await db.credit_notes.insert_one(credit_note.dict())

    # Request CAE for credit note if original sale was authorized by AFIP
    # Factura A(1)→NC-A(3)  Factura B(6)→NC-B(8)  Factura C(11)→NC-C(13)
    NC_TIPO_MAP = {1: 3, 6: 8, 11: 13}
    nc_tipo = NC_TIPO_MAP.get(sale_obj.tipo_comprobante) if sale_obj.tipo_comprobante else None
    if sale_obj.afip_estado == "autorizado" and nc_tipo and sale_obj.nro_comprobante_afip:
        afip_cfg = await db.afip_config.find_one({"empresa_id": user.empresa_id, "activo": True})
        if afip_cfg and afip_cfg.get("cert_pem") and afip_cfg.get("key_pem_encrypted"):
            try:
                token_a, sign_a = await _afip_service.get_token_sign(afip_cfg, db, SECRET_KEY)
                tax_rate = afip_cfg.get("tax_rate", 0.21) if nc_tipo != 13 else 0.0
                if tax_rate > 0:
                    nc_subtotal = round(total_return / (1 + tax_rate), 2)
                    nc_impuestos = round(total_return - nc_subtotal, 2)
                else:
                    nc_subtotal = round(total_return, 2)
                    nc_impuestos = 0.0
                nc_sale_dict = {
                    "total": round(total_return, 2),
                    "subtotal": nc_subtotal,
                    "impuestos": nc_impuestos,
                    "impuestos_extra_total": 0.0,
                }
                cbtes_asoc = [{
                    "Tipo": sale_obj.tipo_comprobante,
                    "PtoVta": afip_cfg["punto_venta"],
                    "Nro": sale_obj.nro_comprobante_afip,
                }]
                nc_result = await _afip_service.solicitar_cae(
                    nc_sale_dict, afip_cfg, token_a, sign_a, nc_tipo,
                    cuit_receptor=sale_obj.cuit_receptor,
                    cbtes_asoc=cbtes_asoc,
                )
                await db.credit_notes.update_one(
                    {"id": credit_note.id},
                    {"$set": {
                        "cae": nc_result["cae"],
                        "cae_vencimiento": nc_result["cae_vencimiento"],
                        "afip_estado": "autorizado",
                        "tipo_comprobante_nc": nc_tipo,
                        "nro_comprobante_afip": nc_result["nro_comprobante"],
                    }}
                )
                credit_note.cae = nc_result["cae"]
                credit_note.cae_vencimiento = nc_result["cae_vencimiento"]
                credit_note.afip_estado = "autorizado"
                credit_note.tipo_comprobante_nc = nc_tipo
                credit_note.nro_comprobante_afip = nc_result["nro_comprobante"]
            except Exception as e:
                logger.warning(f"Error al obtener CAE para nota de crédito {numero_nota_credito}: {e}")
                await db.credit_notes.update_one(
                    {"id": credit_note.id},
                    {"$set": {
                        "afip_estado": "contingencia",
                        "afip_error": str(e),
                        "tipo_comprobante_nc": nc_tipo,
                    }}
                )

    # Reduce cash session monto_ventas
    await db.cash_sessions.update_one(
        {"id": sale_obj.session_id},
        {"$inc": {"monto_ventas": -total_return}}
    )

    # Cash movement
    movement = CashMovement(
        empresa_id=user.empresa_id,
        session_id=sale_obj.session_id,
        tipo=MovementType.DEVOLUCION,
        monto=-total_return,
        descripcion=f"Nota de crédito {numero_nota_credito} - {numero_devolucion} - Factura {sale_obj.numero_factura}",
        venta_id=sale_id
    )
    await db.cash_movements.insert_one(movement.dict())

    return {
        "message": "Devolución procesada exitosamente",
        "numero_devolucion": numero_devolucion,
        "numero_nota_credito": numero_nota_credito,
        "cae_nc": credit_note.cae,
        "afip_estado_nc": credit_note.afip_estado,
        "total": total_return
    }

# Cash Reports routes
@api_router.get("/cash-sessions/{session_id}/movements", response_model=List[CashMovement])
async def get_session_movements(session_id: str, user: User = Depends(get_current_user)):
    movements = await db.cash_movements.find({"session_id": session_id, "empresa_id": user.empresa_id}).sort("fecha", 1).to_list(1000)
    return [CashMovement(**movement) for movement in movements]

@api_router.get("/cash-sessions/{session_id}/report")
async def get_cash_session_report(session_id: str, user: User = Depends(get_current_user)):
    session = await db.cash_sessions.find_one({"id": session_id, "empresa_id": user.empresa_id})
    if not session:
        raise HTTPException(status_code=404, detail="Sesión no encontrada")

    # Get movements
    movements_docs = await db.cash_movements.find({"session_id": session_id, "empresa_id": user.empresa_id}).sort("fecha", 1).to_list(1000)
    movements = [CashMovement(**movement) for movement in movements_docs]

    # Get sales details
    sales_docs = await db.sales.find({"session_id": session_id, "empresa_id": user.empresa_id}).to_list(1000)
    sales = [Sale(**sale) for sale in sales_docs]

    # Get user info
    user_doc = await db.users.find_one({"id": session["user_id"], "empresa_id": user.empresa_id})
    user_info = User(**user_doc) if user_doc else None

    # Get branch info
    branch_doc = await db.branches.find_one({"id": session["branch_id"], "empresa_id": user.empresa_id})
    branch_info = Branch(**branch_doc) if branch_doc else None

    # Devoluciones de esta sesión para descontar del resumen
    sale_ids = [s.id for s in sales]
    returns_docs = await db.sale_returns.find({"sale_id": {"$in": sale_ids}, "empresa_id": user.empresa_id}).to_list(1000)
    returned_by_sale = {}
    for ret in returns_docs:
        returned_by_sale[ret["sale_id"]] = returned_by_sale.get(ret["sale_id"], 0) + ret["total"]

    def net_total(sale):
        return sale.total - returned_by_sale.get(sale.id, 0)

    method_income = {'efectivo': 0.0, 'tarjeta': 0.0, 'transferencia': 0.0}
    for s in sales:
        returned = returned_by_sale.get(s.id, 0)
        if s.pagos and len(s.pagos) > 1:
            ratio = (1 - returned / s.total) if s.total > 0 else 1
            for p in s.pagos:
                key = p.metodo.value if hasattr(p.metodo, 'value') else p.metodo
                if key in method_income:
                    method_income[key] += p.monto * ratio
        else:
            key = s.metodo_pago.value if hasattr(s.metodo_pago, 'value') else s.metodo_pago
            if key in method_income:
                method_income[key] += net_total(s)

    return {
        "session": CashSession(**session),
        "movements": movements,
        "sales": sales,
        "user": user_info,
        "branch": branch_info,
        "resumen": {
            "total_ventas": len(sales),
            "ingresos_efectivo": method_income['efectivo'],
            "ingresos_tarjeta": method_income['tarjeta'],
            "ingresos_transferencia": method_income['transferencia'],
        }
    }

# Dashboard routes
@api_router.get("/dashboard/stats")
async def get_dashboard_stats(user: User = Depends(get_current_user)):
    is_admin_or_supervisor = user.rol in [UserRole.ADMIN, UserRole.SUPERVISOR]

    # Today's sales — use Argentina local time (UTC-3) so "today" matches the user's calendar day
    AR_TZ = timezone(timedelta(hours=-3))
    today = datetime.now(AR_TZ).replace(hour=0, minute=0, second=0, microsecond=0).astimezone(timezone.utc)
    tomorrow = today + timedelta(days=1)

    sales_filter = {"empresa_id": user.empresa_id, "fecha": {"$gte": today, "$lt": tomorrow}}
    if not is_admin_or_supervisor and user.branch_id:
        sales_filter["branch_id"] = user.branch_id

    # Proyección: este resumen solo usa id/total/branch_id de cada venta, no hace falta
    # traer los items ni los campos de AFIP de cada una (esto se llama en cada carga
    # del home, es el endpoint más golpeado de toda la app).
    today_sales = await db.sales.find(sales_filter, {"id": 1, "total": 1, "branch_id": 1, "vendido_pedidosya": 1}).to_list(1000)
    today_sale_ids = [s['id'] for s in today_sales]
    today_returns = await db.sale_returns.find(
        {"sale_id": {"$in": today_sale_ids}, "empresa_id": user.empresa_id},
        {"sale_id": 1, "total": 1}
    ).to_list(1000)
    returned_by_sale_today = {}
    for ret in today_returns:
        returned_by_sale_today[ret["sale_id"]] = returned_by_sale_today.get(ret["sale_id"], 0) + ret["total"]
    total_ventas_hoy = sum(sale['total'] - returned_by_sale_today.get(sale['id'], 0) for sale in today_sales)
    numero_ventas_hoy = len(today_sales)
    pedidosya_sales_today = [s for s in today_sales if s.get("vendido_pedidosya")]
    total_pedidosya_hoy = sum(sale['total'] - returned_by_sale_today.get(sale['id'], 0) for sale in pedidosya_sales_today)
    numero_pedidosya_hoy = len(pedidosya_sales_today)

    # Per-branch breakdown for admin
    ventas_por_sucursal = []
    if user.rol == UserRole.ADMIN:
        branches_list = await db.branches.find({"empresa_id": user.empresa_id, "activo": True}).to_list(1000)
        branch_map = {b["id"]: b["nombre"] for b in branches_list}
        branch_totals = {}
        for sale in today_sales:
            bid = sale.get("branch_id") or "global"
            net = sale["total"] - returned_by_sale_today.get(sale["id"], 0)
            if bid not in branch_totals:
                branch_totals[bid] = {"total": 0, "cantidad": 0}
            branch_totals[bid]["total"] += net
            branch_totals[bid]["cantidad"] += 1
        for bid, data in branch_totals.items():
            nombre = branch_map.get(bid, "Sin sucursal") if bid != "global" else "Sin sucursal"
            ventas_por_sucursal.append({"branch_id": bid, "nombre": nombre, "total": data["total"], "cantidad": data["cantidad"]})
        ventas_por_sucursal.sort(key=lambda x: x["total"], reverse=True)

    # Total products
    total_productos = await db.products.count_documents({"empresa_id": user.empresa_id, "activo": True})

    # Low stock from branch_products (real per-branch stock)
    # Exclude combo products and products with control_stock=False
    excluded_dash = await db.products.find(
        {"empresa_id": user.empresa_id, "$or": [{"kind": "combo"}, {"control_stock": False}]},
        {"id": 1}
    ).to_list(100000)
    excluded_ids_dash = [p["id"] for p in excluded_dash]

    bp_filter = {
        "empresa_id": user.empresa_id,
        "activo": True,
        "$expr": {"$lte": ["$stock", "$stock_minimo"]}
    }
    if excluded_ids_dash:
        bp_filter["product_id"] = {"$nin": excluded_ids_dash}
    if not is_admin_or_supervisor and user.branch_id:
        bp_filter["branch_id"] = user.branch_id
    elif is_admin_or_supervisor and user.rol == UserRole.SUPERVISOR and user.branch_id:
        bp_filter["branch_id"] = user.branch_id

    # Check if low stock alerts are enabled in config
    empresa_config = await db.configuration.find_one({"empresa_id": user.empresa_id})
    low_stock_enabled = empresa_config.get("low_stock_alert_enabled", True) if empresa_config else True

    bajo_stock_count = 0
    preview = []
    if low_stock_enabled:
        bajo_stock_count = await db.branch_products.count_documents(bp_filter)
        bajo_stock_bps_preview = await db.branch_products.find(bp_filter).to_list(5)
    else:
        bajo_stock_bps_preview = []

    # Build preview list (up to 5) with product names
    for bp in bajo_stock_bps_preview:
        prod = await db.products.find_one({"id": bp["product_id"], "empresa_id": user.empresa_id})
        branch = await db.branches.find_one({"id": bp["branch_id"], "empresa_id": user.empresa_id})
        if prod:
            preview.append({
                "id": bp["id"],
                "nombre": prod.get("nombre", ""),
                "sucursal": branch.get("nombre", "") if branch else "",
                "stock": bp.get("stock", 0),
                "stock_minimo": bp.get("stock_minimo", 0),
                "ubicacion": bp.get("ubicacion"),
            })

    sucursales_count = await db.branches.count_documents({"empresa_id": user.empresa_id, "activo": True})
    categorias_count = await db.categories.count_documents({"empresa_id": user.empresa_id})

    return {
        "ventas_hoy": {
            "total": total_ventas_hoy,
            "cantidad": numero_ventas_hoy,
            "por_sucursal": ventas_por_sucursal,
            "pedidosya_total": total_pedidosya_hoy,
            "pedidosya_cantidad": numero_pedidosya_hoy,
        },
        "productos": {
            "total": total_productos,
            "bajo_stock": bajo_stock_count
        },
        "productos_bajo_stock": preview,
        "onboarding": {
            "sucursales": sucursales_count,
            "categorias": categorias_count,
            "productos": total_productos,
        }
    }

@api_router.get("/dashboard/ventas-diarias")
async def get_ventas_diarias(
    dias: int = Query(60, ge=7, le=90),
    branch_id: Optional[str] = Query(None),
    user: User = Depends(get_current_user)
):
    # Usar timezone local de Argentina (UTC-3, sin DST)
    AR_TZ = timezone(timedelta(hours=-3))
    hoy_local = datetime.now(AR_TZ).replace(hour=0, minute=0, second=0, microsecond=0)
    desde_local = hoy_local - timedelta(days=dias - 1)
    # Convertir a UTC para el filtro de MongoDB
    desde_utc = desde_local.astimezone(timezone.utc)

    filtro = {"empresa_id": user.empresa_id, "fecha": {"$gte": desde_utc}}
    if branch_id:
        filtro["branch_id"] = branch_id
    ventas = await db.sales.find(filtro, {"id": 1, "fecha": 1, "total": 1}).to_list(100000)

    # Traer devoluciones de esas ventas para descontar
    sale_ids = [v["id"] for v in ventas if v.get("id")]
    returns_docs = await db.sale_returns.find({"sale_id": {"$in": sale_ids}, "empresa_id": user.empresa_id}, {"sale_id": 1, "total": 1}).to_list(100000)
    returned_by_sale = {}
    for r in returns_docs:
        returned_by_sale[r["sale_id"]] = returned_by_sale.get(r["sale_id"], 0) + r.get("total", 0)

    # Agrupar por fecha local (no UTC)
    totals: dict = {}
    for v in ventas:
        fecha = v.get("fecha")
        if not fecha:
            continue
        if isinstance(fecha, str):
            day = fecha[:10]
        else:
            fecha_local = fecha.astimezone(AR_TZ) if fecha.tzinfo else fecha.replace(tzinfo=timezone.utc).astimezone(AR_TZ)
            day = fecha_local.strftime("%Y-%m-%d")
        net = v.get("total", 0) - returned_by_sale.get(v.get("id", ""), 0)
        totals[day] = totals.get(day, 0) + net

    # Rellenar todos los días del rango con 0 si no hay ventas
    result = []
    for i in range(dias):
        d = (desde_local + timedelta(days=i)).strftime("%Y-%m-%d")
        result.append({"fecha": d, "total": round(totals.get(d, 0), 2)})

    return result

@api_router.get("/dashboard/stock-alerts")
async def get_stock_alerts(
    page: int = Query(1, ge=1),
    per_page: int = Query(20, ge=1, le=10000),
    user: User = Depends(get_current_user)
):
    is_admin = user.rol == UserRole.ADMIN

    # Exclude combo products and products with control_stock=False
    excluded_prods = await db.products.find(
        {"empresa_id": user.empresa_id, "$or": [{"kind": "combo"}, {"control_stock": False}]},
        {"id": 1}
    ).to_list(100000)
    excluded_ids = [p["id"] for p in excluded_prods]

    bp_filter = {
        "empresa_id": user.empresa_id,
        "activo": True,
        "$expr": {"$lte": ["$stock", "$stock_minimo"]}
    }
    if excluded_ids:
        bp_filter["product_id"] = {"$nin": excluded_ids}
    # Supervisor and cajero: filter to their branch
    if user.rol != UserRole.ADMIN and user.branch_id:
        bp_filter["branch_id"] = user.branch_id

    empresa_config = await db.configuration.find_one({"empresa_id": user.empresa_id})
    if not (empresa_config.get("low_stock_alert_enabled", True) if empresa_config else True):
        return {"items": [], "total": 0, "page": page, "per_page": per_page}

    total = await db.branch_products.count_documents(bp_filter)
    skip = (page - 1) * per_page
    bajo_stock_bps = await db.branch_products.find(bp_filter).skip(skip).limit(per_page).to_list(per_page)

    # Fetch product and branch info
    items = []
    for bp in bajo_stock_bps:
        prod = await db.products.find_one({"id": bp["product_id"], "empresa_id": user.empresa_id})
        branch = await db.branches.find_one({"id": bp["branch_id"], "empresa_id": user.empresa_id})
        items.append({
            "branch_product_id": bp["id"],
            "product_id": bp["product_id"],
            "branch_id": bp["branch_id"],
            "nombre": prod.get("nombre", "") if prod else "",
            "codigo_barras": prod.get("codigo_barras", "") if prod else "",
            "sucursal": branch.get("nombre", "") if branch else "",
            "stock": bp.get("stock", 0),
            "stock_minimo": bp.get("stock_minimo", 0),
            "diferencia": bp.get("stock", 0) - bp.get("stock_minimo", 0),
            "ubicacion": bp.get("ubicacion"),
        })

    return {
        "items": items,
        "total": total,
        "page": page,
        "per_page": per_page,
        "total_pages": max(1, -(-total // per_page))
    }

@api_router.get("/dashboard/stock-alerts/export")
async def export_stock_alerts(
    format: str = Query("xlsx"),
    user: User = Depends(get_current_user)
):
    excluded_prods_exp = await db.products.find(
        {"empresa_id": user.empresa_id, "$or": [{"kind": "combo"}, {"control_stock": False}]},
        {"id": 1}
    ).to_list(100000)
    excluded_ids_exp = [p["id"] for p in excluded_prods_exp]

    bp_filter = {
        "empresa_id": user.empresa_id,
        "activo": True,
        "$expr": {"$lte": ["$stock", "$stock_minimo"]}
    }
    if excluded_ids_exp:
        bp_filter["product_id"] = {"$nin": excluded_ids_exp}
    if user.rol != UserRole.ADMIN and user.branch_id:
        bp_filter["branch_id"] = user.branch_id

    bajo_stock_bps = await db.branch_products.find(bp_filter).to_list(10000)

    rows = []
    for bp in bajo_stock_bps:
        prod = await db.products.find_one({"id": bp["product_id"], "empresa_id": user.empresa_id})
        branch = await db.branches.find_one({"id": bp["branch_id"], "empresa_id": user.empresa_id})
        rows.append({
            "Producto": prod.get("nombre", "") if prod else "",
            "Código de Barras": prod.get("codigo_barras", "") if prod else "",
            "Sucursal": branch.get("nombre", "") if branch else "",
            "Stock Actual": bp.get("stock", 0),
            "Stock Mínimo": bp.get("stock_minimo", 0),
            "Diferencia": bp.get("stock", 0) - bp.get("stock_minimo", 0)
        })

    return _rows_to_export_response(rows, "stock_bajo", format, sheet_name="Stock bajo")

# Proveedores routes
@api_router.post("/proveedores", response_model=Proveedor)
async def create_proveedor(
    proveedor_data: ProveedorCreate,
    user: User = Depends(require_role([UserRole.ADMIN, UserRole.SUPERVISOR]))
):
    proveedor = Proveedor(**proveedor_data.dict(), empresa_id=user.empresa_id)
    await db.proveedores.insert_one(proveedor.dict())
    return proveedor

@api_router.get("/proveedores", response_model=List[Proveedor])
async def get_proveedores(
    user: User = Depends(require_role([UserRole.ADMIN, UserRole.SUPERVISOR]))
):
    proveedores = await db.proveedores.find(
        {"empresa_id": user.empresa_id}
    ).sort("nombre", 1).to_list(1000)
    return [Proveedor(**p) for p in proveedores]

@api_router.put("/proveedores/{proveedor_id}", response_model=Proveedor)
async def update_proveedor(
    proveedor_id: str,
    proveedor_data: ProveedorUpdate,
    user: User = Depends(require_role([UserRole.ADMIN, UserRole.SUPERVISOR]))
):
    proveedor = await db.proveedores.find_one({"id": proveedor_id, "empresa_id": user.empresa_id})
    if not proveedor:
        raise HTTPException(status_code=404, detail="Proveedor not found")
    update_data = {k: v for k, v in proveedor_data.dict().items() if v is not None}
    if update_data:
        await db.proveedores.update_one({"id": proveedor_id}, {"$set": update_data})
    updated = await db.proveedores.find_one({"id": proveedor_id})
    return Proveedor(**updated)

@api_router.delete("/proveedores/{proveedor_id}")
async def delete_proveedor(
    proveedor_id: str,
    user: User = Depends(require_role([UserRole.ADMIN]))
):
    proveedor = await db.proveedores.find_one({"id": proveedor_id, "empresa_id": user.empresa_id})
    if not proveedor:
        raise HTTPException(status_code=404, detail="Proveedor not found")
    await db.proveedores.update_one({"id": proveedor_id}, {"$set": {"activo": False}})
    return {"message": "Proveedor deactivated"}

# Compras routes
@api_router.post("/compras", response_model=Compra)
async def create_compra(
    compra_data: CompraCreate,
    request: Request,
    user: User = Depends(require_role([UserRole.ADMIN, UserRole.SUPERVISOR]))
):
    cfg = await db.configuration.find_one({"empresa_id": user.empresa_id}) or {}
    redondeo = cfg.get("redondeo_precio", 100)

    def _redondear_precio(valor: float) -> float:
        import math
        if not redondeo:
            return round(valor, 2)
        return math.ceil(valor / redondeo) * redondeo

    proveedor_nombre = None
    if compra_data.proveedor_id:
        prov = await db.proveedores.find_one({"id": compra_data.proveedor_id, "empresa_id": user.empresa_id})
        if prov:
            proveedor_nombre = prov["nombre"]

    audit_origen = _audit_origen(request, "compras", "compra")
    audit_cambios = []
    # Process items: capture costo_anterior and update branch products in one pass
    enriched_items = []
    for item in compra_data.items:
        item_dict = item.dict()
        if item.product_id and compra_data.sucursal_id:
            bp = await db.branch_products.find_one({
                "product_id": item.product_id,
                "branch_id": compra_data.sucursal_id,
                "empresa_id": user.empresa_id
            })
            if bp:
                item_dict["costo_anterior"] = bp.get("costo")
                bp_update: dict = {"costo": item.precio_unitario}
                if item.actualizar_precio:
                    if item.nuevo_precio is not None:
                        bp_update["precio"] = item.nuevo_precio
                    else:
                        margen = bp.get("margen") or 0
                        bp_update["precio"] = _redondear_precio(item.precio_unitario * (1 + margen / 100))
                    if item.nuevo_margen is not None:
                        bp_update["margen"] = item.nuevo_margen
                await db.branch_products.update_one(
                    {"id": bp["id"]},
                    {"$set": bp_update, "$inc": {"stock": int(item.cantidad)}}
                )
                audit_cambios += _audit_cambios(item.product_id, compra_data.sucursal_id, bp, bp_update)
            else:
                global_product = await db.products.find_one({"id": item.product_id, "empresa_id": user.empresa_id})
                if global_product:
                    new_bp = BranchProduct(
                        empresa_id=user.empresa_id,
                        product_id=item.product_id,
                        branch_id=compra_data.sucursal_id,
                        precio=global_product.get("precio", 0),
                        stock=int(item.cantidad),
                        stock_minimo=global_product.get("stock_minimo", 10),
                        costo=item.precio_unitario,
                    )
                    await db.branch_products.insert_one(new_bp.dict())
                    audit_cambios += _audit_cambios(item.product_id, compra_data.sucursal_id, None, new_bp.dict())
        enriched_items.append(item_dict)

    compra_dict = compra_data.dict()
    compra_dict["items"] = enriched_items
    compra = Compra(
        **compra_dict,
        empresa_id=user.empresa_id,
        proveedor_nombre=proveedor_nombre,
        registrado_por=user.id
    )
    await db.compras.insert_one(compra.dict())
    await registrar_log_precios(user, audit_origen, audit_cambios, detalle=f"Compra {compra.id}",
                                referencia_tipo="compra", referencia_id=compra.id)
    return compra

@api_router.get("/compras")
async def get_compras(
    proveedor_id: Optional[str] = None,
    fecha_desde: Optional[datetime] = None,
    fecha_hasta: Optional[datetime] = None,
    search: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    per_page: int = Query(20, ge=1, le=5000),  # el tope alto es para el export (todo el rango, no paginado)
    user: User = Depends(require_role([UserRole.ADMIN, UserRole.SUPERVISOR]))
):
    query = {"empresa_id": user.empresa_id}
    if proveedor_id:
        query["proveedor_id"] = proveedor_id
    if fecha_desde or fecha_hasta:
        query["fecha"] = {}
        if fecha_desde:
            query["fecha"]["$gte"] = fecha_desde
        if fecha_hasta:
            query["fecha"]["$lt"] = fecha_hasta
    if search and search.strip():
        term = re.escape(search.strip())
        query["$or"] = [
            {"numero_factura": {"$regex": term, "$options": "i"}},
            {"proveedor_nombre": {"$regex": term, "$options": "i"}},
            {"items.descripcion": {"$regex": term, "$options": "i"}},
        ]
    total = await db.compras.count_documents(query)
    skip = (page - 1) * per_page
    compras = await db.compras.find(query).sort("fecha", -1).skip(skip).limit(per_page).to_list(per_page)
    return {
        "items": [Compra(**c).dict() for c in compras],
        "total": total,
        "page": page,
        "per_page": per_page,
        "total_pages": max(1, -(-total // per_page))
    }

@api_router.get("/reportes/compras")
async def get_reporte_compras(
    fecha_desde: str = Query(...),
    fecha_hasta: str = Query(...),
    sucursal_id: Optional[str] = Query(None),
    proveedor_id: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    per_page: int = Query(20, ge=1, le=5000),  # el tope alto es para el export (todo el rango, no paginado)
    user: User = Depends(require_role([UserRole.ADMIN, UserRole.SUPERVISOR])),
):
    """Reemplaza al patrón de PurchasesReport (`GET /compras?per_page=5000` sin
    filtro de fecha y con todo el filtrado/agregado hecho en el navegador sobre
    el historial completo). Stats/gráfico/top proveedores se calculan acá con
    aggregate() de Mongo sobre el rango pedido; la tabla solo trae la página."""
    AR_TZ = timezone(timedelta(hours=-3))
    desde_local = datetime.strptime(fecha_desde, "%Y-%m-%d").replace(hour=0, minute=0, second=0, tzinfo=AR_TZ)
    hasta_local = datetime.strptime(fecha_hasta, "%Y-%m-%d").replace(hour=23, minute=59, second=59, tzinfo=AR_TZ)
    _validar_rango_fechas(desde_local, hasta_local, max_dias=366)
    desde_utc = desde_local.astimezone(timezone.utc)
    hasta_utc = hasta_local.astimezone(timezone.utc)

    query: dict = {
        "empresa_id": user.empresa_id,
        "fecha": {"$gte": desde_utc, "$lte": hasta_utc},
    }
    if sucursal_id and sucursal_id != "all":
        query["sucursal_id"] = sucursal_id
    if proveedor_id and proveedor_id != "all":
        query["proveedor_id"] = proveedor_id
    if search and search.strip():
        term = re.escape(search.strip())
        query["$or"] = [
            {"numero_factura": {"$regex": term, "$options": "i"}},
            {"proveedor_nombre": {"$regex": term, "$options": "i"}},
            {"items.descripcion": {"$regex": term, "$options": "i"}},
        ]

    stats_pipeline = [
        {"$match": query},
        {"$addFields": {"day_key": {"$dateToString": {"format": "%Y-%m-%d", "date": "$fecha", "timezone": "-03:00"}}}},
        {"$facet": {
            "overall": [{"$group": {
                "_id": None, "totalCompras": {"$sum": 1}, "totalGastado": {"$sum": "$total"},
            }}],
            "byProveedor": [{"$group": {
                "_id": {"$ifNull": ["$proveedor_id", "sin_proveedor"]},
                "nombre": {"$first": {"$ifNull": ["$proveedor_nombre", "Sin proveedor"]}},
                "count": {"$sum": 1}, "total": {"$sum": "$total"},
            }}],
            "byBranch": [{"$group": {
                "_id": {"$ifNull": ["$sucursal_id", "sin_sucursal"]},
                "count": {"$sum": 1}, "total": {"$sum": "$total"},
            }}],
            "daily": [{"$group": {
                "_id": "$day_key", "total": {"$sum": "$total"}, "count": {"$sum": 1},
            }}],
        }},
    ]
    agg_result = await db.compras.aggregate(stats_pipeline, allowDiskUse=True).to_list(1)
    facets = agg_result[0] if agg_result else {}

    overall = (facets.get("overall") or [{}])[0]
    total_compras = overall.get("totalCompras", 0)
    total_gastado = float(overall.get("totalGastado", 0.0))
    promedio = (total_gastado / total_compras) if total_compras else 0.0

    by_proveedor = {}
    for p in facets.get("byProveedor", []):
        by_proveedor[p["_id"]] = {
            "count": p.get("count", 0),
            "total": round(float(p.get("total", 0.0)), 2),
            "nombre": p.get("nombre") or "Sin proveedor",
        }

    branches_list = await db.branches.find({"empresa_id": user.empresa_id}, {"id": 1, "nombre": 1}).to_list(1000)
    branch_name_map = {b["id"]: b["nombre"] for b in branches_list}
    by_branch = {}
    for b in facets.get("byBranch", []):
        bkey = b["_id"]
        by_branch[bkey] = {
            "count": b.get("count", 0),
            "total": round(float(b.get("total", 0.0)), 2),
            "nombre": branch_name_map.get(bkey, "Sin sucursal" if bkey == "sin_sucursal" else bkey),
        }

    daily_list = sorted([
        {"key": d["_id"], "fecha": f"{d['_id'][8:10]}/{d['_id'][5:7]}", "total": round(float(d.get("total", 0.0)), 2), "count": d.get("count", 0)}
        for d in facets.get("daily", []) if d.get("_id")
    ], key=lambda x: x["key"])

    top_proveedores = sorted(
        [{"nombre": p["nombre"], "total": p["total"]} for p in by_proveedor.values()],
        key=lambda x: x["total"], reverse=True
    )[:6]

    raw_page = await db.compras.find(query).sort("fecha", -1).skip((page - 1) * per_page).limit(per_page).to_list(per_page)
    items = []
    for c in raw_page:
        try:
            items.append(Compra(**c).dict())
        except Exception as e:
            logger.warning(f"Skipping invalid compra {c.get('id')} in reporte de compras: {e}")
            continue

    return {
        "items": items,
        "total": total_compras,
        "page": page,
        "per_page": per_page,
        "stats": {
            "totalCompras": total_compras,
            "totalGastado": round(total_gastado, 2),
            "promedio": round(promedio, 2),
            "byProveedor": by_proveedor,
            "byBranch": by_branch,
        },
        "daily": daily_list,
        "topProveedores": top_proveedores,
    }

@api_router.get("/compras/{compra_id}", response_model=Compra)
async def get_compra(
    compra_id: str,
    user: User = Depends(require_role([UserRole.ADMIN, UserRole.SUPERVISOR]))
):
    compra = await db.compras.find_one({"id": compra_id, "empresa_id": user.empresa_id})
    if not compra:
        raise HTTPException(status_code=404, detail="Compra not found")
    return Compra(**compra)

@api_router.put("/compras/{compra_id}", response_model=Compra)
async def update_compra(
    compra_id: str,
    compra_data: CompraUpdate,
    user: User = Depends(require_role([UserRole.ADMIN, UserRole.SUPERVISOR]))
):
    compra = await db.compras.find_one({"id": compra_id, "empresa_id": user.empresa_id})
    if not compra:
        raise HTTPException(status_code=404, detail="Compra not found")
    update_data = {k: v for k, v in compra_data.dict().items() if v is not None}
    if "proveedor_id" in update_data:
        prov = await db.proveedores.find_one({"id": update_data["proveedor_id"], "empresa_id": user.empresa_id})
        update_data["proveedor_nombre"] = prov["nombre"] if prov else None
    if update_data:
        await db.compras.update_one({"id": compra_id}, {"$set": update_data})
    updated = await db.compras.find_one({"id": compra_id})
    return Compra(**updated)

@api_router.delete("/compras/{compra_id}")
async def delete_compra(
    compra_id: str,
    user: User = Depends(require_role([UserRole.ADMIN]))
):
    compra = await db.compras.find_one({"id": compra_id, "empresa_id": user.empresa_id})
    if not compra:
        raise HTTPException(status_code=404, detail="Compra not found")
    await db.compras.delete_one({"id": compra_id})
    return {"message": "Compra deleted"}

@api_router.post("/compras/{compra_id}/distribuir", response_model=Compra)
async def distribuir_compra(
    compra_id: str,
    data: DistribucionCreate,
    request: Request,
    user: User = Depends(require_role([UserRole.ADMIN, UserRole.SUPERVISOR]))
):
    compra = await db.compras.find_one({"id": compra_id, "empresa_id": user.empresa_id})
    if not compra:
        raise HTTPException(status_code=404, detail="Compra not found")

    branch = await db.branches.find_one({"id": data.sucursal_id, "empresa_id": user.empresa_id})
    if not branch:
        raise HTTPException(status_code=404, detail="Sucursal not found")

    cfg = await db.configuration.find_one({"empresa_id": user.empresa_id}) or {}
    redondeo = cfg.get("redondeo_precio", 100)
    def _redondear(v: float) -> float:
        import math
        return math.ceil(v / redondeo) * redondeo if redondeo else round(v, 2)

    # Calcular saldo disponible por product_id
    ya_distribuido: dict = {}
    for d in compra.get("distribuciones", []):
        for it in d.get("items", []):
            pid = it.get("product_id")
            if pid:
                ya_distribuido[pid] = ya_distribuido.get(pid, 0) + float(it.get("cantidad", 0))

    original_qty: dict = {}
    costo_por_producto: dict = {}
    for it in compra.get("items", []):
        pid = it.get("product_id")
        if pid:
            original_qty[pid] = original_qty.get(pid, 0) + float(it.get("cantidad", 0))
            if it.get("precio_unitario") is not None:
                costo_por_producto[pid] = float(it["precio_unitario"])

    # Validar saldo
    for item in data.items:
        if not item.actualizar_stock or item.cantidad <= 0:
            continue
        saldo = original_qty.get(item.product_id, 0) - ya_distribuido.get(item.product_id, 0)
        if item.cantidad > saldo + 0.001:
            raise HTTPException(
                status_code=400,
                detail=f"Saldo insuficiente: disponible {saldo}, solicitado {item.cantidad}"
            )

    # Aplicar a sucursal
    audit_origen = _audit_origen(request, "compras", "distribucion_compra")
    audit_cambios = []
    distribucion_items = []
    for item in data.items:
        if not item.actualizar_stock and not item.actualizar_precio:
            continue

        bp = await db.branch_products.find_one({
            "product_id": item.product_id,
            "branch_id": data.sucursal_id,
            "empresa_id": user.empresa_id
        })

        update_op: dict = {}
        set_fields: dict = {}

        costo = costo_por_producto.get(item.product_id)
        if costo is not None:
            set_fields["costo"] = costo

        if item.actualizar_precio:
            if item.nuevo_precio is not None:
                set_fields["precio"] = item.nuevo_precio
            if item.nuevo_margen is not None:
                set_fields["margen"] = item.nuevo_margen

        if set_fields:
            update_op["$set"] = set_fields

        if item.actualizar_stock and item.cantidad > 0:
            update_op.setdefault("$inc", {})["stock"] = int(item.cantidad)
            await db.products.update_one(
                {"id": item.product_id, "empresa_id": user.empresa_id},
                {"$inc": {"stock": int(item.cantidad)}}
            )

        if update_op:
            if bp:
                await db.branch_products.update_one({"id": bp["id"]}, update_op)
                audit_cambios += _audit_cambios(item.product_id, data.sucursal_id, bp, set_fields)
            else:
                global_product = await db.products.find_one({"id": item.product_id, "empresa_id": user.empresa_id})
                if global_product:
                    bp_data = dict(
                        empresa_id=user.empresa_id,
                        product_id=item.product_id,
                        branch_id=data.sucursal_id,
                        precio=item.nuevo_precio or global_product.get("precio", 0),
                        stock=int(item.cantidad) if item.actualizar_stock else 0,
                        stock_minimo=global_product.get("stock_minimo", 10),
                        costo=costo_por_producto.get(item.product_id, global_product.get("costo", 0)),
                    )
                    if item.nuevo_margen is not None:
                        bp_data["margen"] = item.nuevo_margen
                    new_bp = BranchProduct(**bp_data)
                    await db.branch_products.insert_one(new_bp.dict())
                    audit_cambios += _audit_cambios(item.product_id, data.sucursal_id, None, new_bp.dict())

        distribucion_items.append({
            "product_id": item.product_id,
            "cantidad": item.cantidad,
            "nuevo_precio": item.nuevo_precio,
            "nuevo_margen": item.nuevo_margen,
            "actualizo_stock": item.actualizar_stock,
            "actualizo_precio": item.actualizar_precio,
        })

    if not distribucion_items:
        raise HTTPException(status_code=400, detail="No hay ítems para aplicar")

    distribucion = {
        "id": str(uuid.uuid4()),
        "sucursal_id": data.sucursal_id,
        "sucursal_nombre": branch.get("nombre", ""),
        "fecha": datetime.now(timezone.utc),
        "aplicado_por": user.id,
        "items": distribucion_items,
    }

    await db.compras.update_one({"id": compra_id}, {"$push": {"distribuciones": distribucion}})
    await registrar_log_precios(user, audit_origen, audit_cambios, detalle=f"Compra {compra_id}",
                                referencia_tipo="compra", referencia_id=compra_id)
    updated = await db.compras.find_one({"id": compra_id})
    return Compra(**updated)

# ─────────────────────────────────────────────
# TRANSFERENCIAS entre sucursales
# ─────────────────────────────────────────────

class TransferenciaItemInput(BaseModel):
    product_id: str
    cantidad: float
    actualizar_costo: bool = True
    actualizar_precio_venta: bool = True

class TransferenciaCreate(BaseModel):
    sucursal_origen_id: str
    sucursal_destino_id: str
    notas: Optional[str] = None
    items: List[TransferenciaItemInput]


@api_router.post("/transferencias")
async def crear_transferencia(
    data: TransferenciaCreate,
    request: Request,
    user: User = Depends(require_role([UserRole.ADMIN, UserRole.SUPERVISOR]))
):
    if data.sucursal_origen_id == data.sucursal_destino_id:
        raise HTTPException(status_code=400, detail="La sucursal de origen y la de destino deben ser distintas")
    if not data.items:
        raise HTTPException(status_code=400, detail="La transferencia no tiene productos")

    origen = await db.branches.find_one({"id": data.sucursal_origen_id, "empresa_id": user.empresa_id})
    destino = await db.branches.find_one({"id": data.sucursal_destino_id, "empresa_id": user.empresa_id})
    if not origen or not destino:
        raise HTTPException(status_code=404, detail="Sucursal no encontrada")

    cfg = await db.configuration.find_one({"empresa_id": user.empresa_id}) or {}
    redondeo = cfg.get("redondeo_precio", 100)
    allow_negative = cfg.get("allow_negative_stock", False)

    def _redondear(valor: float) -> float:
        import math
        if not redondeo:
            return round(valor, 2)
        return math.ceil(valor / redondeo) * redondeo

    prod_ids = [it.product_id for it in data.items]
    productos = {p["id"]: p for p in await db.products.find(
        {"id": {"$in": prod_ids}, "empresa_id": user.empresa_id}
    ).to_list(None)}
    bps_origen = {bp["product_id"]: bp for bp in await db.branch_products.find(
        {"product_id": {"$in": prod_ids}, "branch_id": data.sucursal_origen_id, "empresa_id": user.empresa_id}
    ).to_list(None)}
    bps_destino = {bp["product_id"]: bp for bp in await db.branch_products.find(
        {"product_id": {"$in": prod_ids}, "branch_id": data.sucursal_destino_id, "empresa_id": user.empresa_id}
    ).to_list(None)}

    # Validación previa (no aplicar nada hasta que todo sea válido)
    for it in data.items:
        if it.product_id not in productos:
            raise HTTPException(status_code=404, detail="Producto de la transferencia no encontrado")
        if it.cantidad is None or it.cantidad <= 0:
            raise HTTPException(status_code=400, detail=f"Cantidad inválida para {productos[it.product_id]['nombre']}")
        stock_origen = (bps_origen.get(it.product_id) or {}).get("stock", 0)
        if not allow_negative and it.cantidad > stock_origen:
            raise HTTPException(
                status_code=400,
                detail=(f"Stock insuficiente en {origen['nombre']} para {productos[it.product_id]['nombre']} "
                        f"(disponible {stock_origen}, solicitado {int(it.cantidad)})")
            )

    audit_origen = _audit_origen(request, "transferencias", "transferencia")
    audit_cambios = []
    items_registro = []
    total_unidades = 0.0
    total_valor = 0.0

    for it in data.items:
        prod = productos[it.product_id]
        bp_o = bps_origen.get(it.product_id)
        bp_d = bps_destino.get(it.product_id)
        cantidad = float(it.cantidad)

        costo_origen = float((bp_o or {}).get("costo") or 0)
        costo_destino_ant = float(bp_d["costo"]) if bp_d and bp_d.get("costo") is not None else None
        precio_destino_ant = float(bp_d["precio"]) if bp_d and bp_d.get("precio") is not None else None
        margen_destino = bp_d.get("margen") if bp_d else None
        if margen_destino is None:
            margen_destino = (bp_o or {}).get("margen")

        costo_destino_nuevo = costo_origen if it.actualizar_costo else costo_destino_ant

        precio_destino_nuevo = precio_destino_ant
        if it.actualizar_precio_venta:
            base_costo = costo_destino_nuevo if costo_destino_nuevo is not None else costo_origen
            if margen_destino is not None and base_costo:
                precio_destino_nuevo = _redondear(base_costo * (1 + float(margen_destino) / 100))

        # Descontar del origen
        if bp_o:
            await db.branch_products.update_one({"id": bp_o["id"]}, {"$inc": {"stock": -int(cantidad)}})
        else:
            nb = BranchProduct(
                empresa_id=user.empresa_id, product_id=it.product_id, branch_id=data.sucursal_origen_id,
                precio=prod.get("precio", 0), stock=-int(cantidad),
                stock_minimo=prod.get("stock_minimo", 10),
            )
            await db.branch_products.insert_one(nb.dict())

        # Sumar al destino
        set_fields = {}
        if it.actualizar_costo and costo_destino_nuevo is not None:
            set_fields["costo"] = costo_destino_nuevo
        if it.actualizar_precio_venta and precio_destino_nuevo is not None:
            set_fields["precio"] = precio_destino_nuevo
        if bp_d:
            upd = {"$inc": {"stock": int(cantidad)}}
            if set_fields:
                upd["$set"] = set_fields
            await db.branch_products.update_one({"id": bp_d["id"]}, upd)
            audit_cambios += _audit_cambios(it.product_id, data.sucursal_destino_id, bp_d, set_fields)
        else:
            nb_kwargs = dict(
                empresa_id=user.empresa_id, product_id=it.product_id, branch_id=data.sucursal_destino_id,
                precio=precio_destino_nuevo if precio_destino_nuevo is not None else prod.get("precio", 0),
                stock=int(cantidad), stock_minimo=prod.get("stock_minimo", 10),
            )
            if costo_destino_nuevo is not None:
                nb_kwargs["costo"] = costo_destino_nuevo
            if margen_destino is not None:
                nb_kwargs["margen"] = float(margen_destino)
            _nb = BranchProduct(**nb_kwargs)
            await db.branch_products.insert_one(_nb.dict())
            audit_cambios += _audit_cambios(it.product_id, data.sucursal_destino_id, None, _nb.dict())

        subtotal = round(cantidad * costo_origen, 2)
        total_unidades += cantidad
        total_valor += subtotal

        items_registro.append({
            "product_id": it.product_id,
            "nombre": prod.get("nombre"),
            "codigo_barras": prod.get("codigo_barras"),
            "cantidad": cantidad,
            "costo_origen": costo_origen,
            "costo_destino_anterior": costo_destino_ant,
            "costo_destino_nuevo": costo_destino_nuevo if it.actualizar_costo else costo_destino_ant,
            "precio_destino_anterior": precio_destino_ant,
            "precio_destino_nuevo": precio_destino_nuevo if it.actualizar_precio_venta else precio_destino_ant,
            "margen_destino": float(margen_destino) if margen_destino is not None else None,
            "actualizo_costo": it.actualizar_costo,
            "actualizo_precio_venta": it.actualizar_precio_venta,
            "subtotal": subtotal,
        })

    doc = {
        "id": str(uuid.uuid4()),
        "empresa_id": user.empresa_id,
        "sucursal_origen_id": data.sucursal_origen_id,
        "sucursal_origen_nombre": origen.get("nombre", ""),
        "sucursal_destino_id": data.sucursal_destino_id,
        "sucursal_destino_nombre": destino.get("nombre", ""),
        "fecha": datetime.now(timezone.utc),
        "registrado_por": user.id,
        "registrado_por_nombre": user.nombre,
        "notas": data.notas,
        "items": items_registro,
        "total_unidades": total_unidades,
        "total_valor": round(total_valor, 2),
    }
    await db.transferencias.insert_one({**doc})
    await registrar_log_precios(
        user, audit_origen, audit_cambios,
        detalle=f"{origen.get('nombre', '')} → {destino.get('nombre', '')}")
    return doc


@api_router.get("/transferencias")
async def listar_transferencias(
    page: int = Query(1, ge=1),
    per_page: int = Query(20, ge=1, le=200),
    sucursal_id: Optional[str] = Query(None),
    user: User = Depends(require_role([UserRole.ADMIN, UserRole.SUPERVISOR]))
):
    query = {"empresa_id": user.empresa_id}
    if sucursal_id:
        query["$or"] = [{"sucursal_origen_id": sucursal_id}, {"sucursal_destino_id": sucursal_id}]
    total = await db.transferencias.count_documents(query)
    skip = (page - 1) * per_page
    docs = await db.transferencias.find(query, {"_id": 0}).sort("fecha", -1).skip(skip).limit(per_page).to_list(per_page)
    return {
        "items": docs,
        "total": total,
        "page": page,
        "per_page": per_page,
        "total_pages": max(1, -(-total // per_page)),
    }


# ─────────────────────────────────────────────
# CUENTA / SUSCRIPCIÓN routes
# ─────────────────────────────────────────────

async def _get_or_create_suscripcion(empresa_id: str) -> dict:
    """Devuelve la suscripción de la empresa; si no existe, crea una trial."""
    doc = await db.suscripciones.find_one({"empresa_id": empresa_id})
    if not doc:
        now = datetime.now(timezone.utc)
        trial_fin = now + timedelta(days=await get_trial_dias())
        dia_facturacion = min(trial_fin.day, 28)
        suscripcion = Suscripcion(
            empresa_id=empresa_id,
            plan_nombre=await get_plan_nombre_suscripcion(),
            precio=await get_precio_suscripcion(),
            status=SuscripcionStatus.TRIAL,
            fecha_inicio=now,
            fecha_vencimiento=trial_fin,
            dia_facturacion=dia_facturacion,
            plan_tipo="mensual",
        )
        await db.suscripciones.insert_one(suscripcion.dict())
        doc = suscripcion.dict()
    # Normalizar vencimiento
    vencimiento = doc["fecha_vencimiento"]
    if isinstance(vencimiento, str):
        vencimiento = datetime.fromisoformat(vencimiento)
    if not vencimiento.tzinfo:
        vencimiento = vencimiento.replace(tzinfo=timezone.utc)
    now = datetime.now(timezone.utc)
    # Auto-actualizar status si corresponde
    if vencimiento < now:
        if doc["status"] == SuscripcionStatus.TRIAL:
            # Trial vencido: sin periodo de gracia, bloqueo inmediato
            await db.suscripciones.update_one(
                {"empresa_id": empresa_id},
                {"$set": {"status": SuscripcionStatus.VENCIDA}}
            )
            doc["status"] = SuscripcionStatus.VENCIDA
        elif doc["status"] == SuscripcionStatus.ACTIVA:
            # Suscripción paga: periodo de gracia configurable
            gracia_fin = vencimiento + timedelta(days=await get_grace_days())
            if now > gracia_fin:
                # Gracia expirada → bloquear
                await db.suscripciones.update_one(
                    {"empresa_id": empresa_id},
                    {"$set": {"status": SuscripcionStatus.VENCIDA}}
                )
                doc["status"] = SuscripcionStatus.VENCIDA
            # else: dentro de gracia, mantener ACTIVA en DB
    return doc


def _calcular_estado_suscripcion(doc: dict, grace_days: int = 15) -> dict:
    """Calcula campos derivados de una suscripción: en_gracia, gracia_vencimiento, bloqueado, dias_restantes."""
    now = datetime.now(timezone.utc)
    vencimiento = doc["fecha_vencimiento"]
    if isinstance(vencimiento, str):
        vencimiento = datetime.fromisoformat(vencimiento)
    if not vencimiento.tzinfo:
        vencimiento = vencimiento.replace(tzinfo=timezone.utc)

    en_gracia = False
    gracia_vencimiento = None
    if doc["status"] == SuscripcionStatus.ACTIVA and vencimiento < now:
        gracia_vencimiento = vencimiento + timedelta(days=grace_days)
        en_gracia = True

    if en_gracia:
        dias_restantes = max(0, (gracia_vencimiento - now).days)
    else:
        dias_restantes = max(0, (vencimiento - now).days)

    bloqueado = doc["status"] in (SuscripcionStatus.VENCIDA, SuscripcionStatus.SUSPENDIDA)
    return {
        "en_gracia": en_gracia,
        "gracia_vencimiento": gracia_vencimiento,
        "dias_restantes": dias_restantes,
        "bloqueado": bloqueado,
    }


@api_router.get("/cuenta/status")
async def get_cuenta_status(user: User = Depends(require_role([UserRole.ADMIN]))):
    doc = await _get_or_create_suscripcion(user.empresa_id)
    estado = _calcular_estado_suscripcion(doc, grace_days=await get_grace_days())
    plan_tier = doc.get("plan_tier", "profesional")
    modules_extra = doc.get("modules_extra", [])
    modules_removidos = doc.get("modules_removidos", [])
    empresa = await db.empresas.find_one({"id": user.empresa_id})
    empresa_nombre = empresa["nombre"] if empresa else ""
    comprobantes_limite_mensual = LIMITE_COMPROBANTES_MENSUAL.get(plan_tier)
    comprobantes_usados_mes = await _contar_comprobantes_mes(user.empresa_id) if comprobantes_limite_mensual is not None else None
    return {
        "id": doc["id"],
        "empresa_nombre": empresa_nombre,
        "plan_nombre": doc["plan_nombre"],
        "precio": doc["precio"],
        "moneda": doc["moneda"],
        "status": doc["status"],
        "fecha_inicio": doc["fecha_inicio"],
        "fecha_vencimiento": doc["fecha_vencimiento"],
        "fue_pagada": doc.get("fue_pagada", False),
        "tipo_cobro": doc.get("tipo_cobro", "manual"),
        "mp_preapproval_id": doc.get("mp_preapproval_id"),
        "dia_facturacion": doc.get("dia_facturacion"),
        "plan_tier": plan_tier,
        "modules_activos": calcular_modules_activos(plan_tier, modules_extra, modules_removidos),
        "addon_tienda": doc.get("addon_tienda", False),
        "sucursales_extra": doc.get("sucursales_extra", 0),
        "usuarios_extra_packs": doc.get("usuarios_extra_packs", 0),
        "descuento_pct": doc.get("descuento_pct", 0),
        "comprobantes_limite_mensual": comprobantes_limite_mensual,
        "comprobantes_usados_mes": comprobantes_usados_mes,
        **estado,
    }


@api_router.get("/auth/suscripcion")
async def get_suscripcion_check(user: User = Depends(require_role([UserRole.ADMIN, UserRole.SUPERVISOR, UserRole.CAJERO]))):
    """Estado de suscripción para control de acceso. Accesible a todos los roles autenticados."""
    doc = await _get_or_create_suscripcion(user.empresa_id)
    estado = _calcular_estado_suscripcion(doc, grace_days=await get_grace_days())
    plan_tier = doc.get("plan_tier", "profesional")
    modules_extra = doc.get("modules_extra", [])
    modules_removidos = doc.get("modules_removidos", [])
    modules_activos = calcular_modules_activos(plan_tier, modules_extra, modules_removidos)
    return {
        "status": doc["status"],
        "fecha_vencimiento": doc["fecha_vencimiento"],
        "fue_pagada": doc.get("fue_pagada", False),
        "plan_tier": plan_tier,
        "modules_activos": modules_activos,
        **estado,
    }


@api_router.get("/cuenta/pagos")
async def get_cuenta_pagos(user: User = Depends(require_role([UserRole.ADMIN]))):
    pagos = await db.pagos_suscripcion.find(
        {"empresa_id": user.empresa_id}
    ).sort("fecha", -1).to_list(50)
    return [PagoSuscripcion(**p) for p in pagos]


@api_router.get("/cuenta/planes")
async def get_planes(user: User = Depends(require_role([UserRole.ADMIN]))):
    precio_emp = await get_precio_emprendedor()
    precio_pro = await get_precio_profesional()
    precio_ent = await get_precio_empresarial()
    whatsapp = await get_whatsapp_numero()
    suscripcion = await db.suscripciones.find_one({"empresa_id": user.empresa_id})
    descuento_pct = (suscripcion or {}).get("descuento_pct", 0)
    def aplicar_descuento(precio: float) -> float:
        if descuento_pct > 0:
            return round(precio * (1 - descuento_pct / 100))
        return precio
    return {
        "tiers": {
            "emprendedor": {"precio_mensual": aplicar_descuento(precio_emp), "precio_anual": aplicar_descuento(precio_emp) * 11, "precio_mensual_original": precio_emp},
            "profesional":  {"precio_mensual": aplicar_descuento(precio_pro), "precio_anual": aplicar_descuento(precio_pro) * 11, "precio_mensual_original": precio_pro},
            "empresarial":  {"precio_mensual": aplicar_descuento(precio_ent), "precio_anual": aplicar_descuento(precio_ent) * 11, "precio_mensual_original": precio_ent},
        },
        "addon_precios": {
            "tienda": await get_precio_tienda(),
            "sucursal_extra": await get_precio_sucursal_extra(),
            "pack_usuarios": await get_precio_pack_usuarios(),
        },
        "whatsapp_numero": whatsapp,
        "descuento_pct": descuento_pct,
    }

@api_router.get("/public/planes")
async def get_planes_public():
    precio_emp = await get_precio_emprendedor()
    precio_pro = await get_precio_profesional()
    precio_ent = await get_precio_empresarial()
    return {
        "tiers": {
            "emprendedor": {"precio_mensual": precio_emp, "precio_anual": precio_emp * 11},
            "profesional":  {"precio_mensual": precio_pro, "precio_anual": precio_pro * 11},
            "empresarial":  {"precio_mensual": precio_ent, "precio_anual": precio_ent * 11},
        },
        "trial_dias": await get_trial_dias(),
    }


@api_router.get("/notificaciones")
async def get_notificaciones(
    page: int = Query(1, ge=1),
    per_page: int = Query(20, ge=1, le=100),
    user: User = Depends(require_role([UserRole.ADMIN]))
):
    skip = (page - 1) * per_page
    total = await db.notificaciones.count_documents({"empresa_id": user.empresa_id})
    items = await db.notificaciones.find(
        {"empresa_id": user.empresa_id}
    ).sort("fecha", -1).skip(skip).limit(per_page).to_list(per_page)
    return {
        "total": total,
        "page": page,
        "per_page": per_page,
        "items": [Notificacion(**n).dict() for n in items],
    }


@api_router.get("/notificaciones/count")
async def get_notificaciones_count(user: User = Depends(require_role([UserRole.ADMIN]))):
    count = await db.notificaciones.count_documents(
        {"empresa_id": user.empresa_id, "leida": False}
    )
    return {"no_leidas": count}


@api_router.put("/notificaciones/leer-todas")
async def marcar_todas_leidas(user: User = Depends(require_role([UserRole.ADMIN]))):
    await db.notificaciones.update_many(
        {"empresa_id": user.empresa_id, "leida": False},
        {"$set": {"leida": True}},
    )
    return {"ok": True}


@api_router.put("/notificaciones/{notif_id}/leer")
async def marcar_notificacion_leida(notif_id: str, user: User = Depends(require_role([UserRole.ADMIN]))):
    result = await db.notificaciones.update_one(
        {"id": notif_id, "empresa_id": user.empresa_id},
        {"$set": {"leida": True}},
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Notificación no encontrada")
    return {"ok": True}


class PagoCreate(BaseModel):
    plan_tipo: str = "mensual"   # "mensual" | "anual"
    plan_tier: str = "profesional"  # "emprendedor" | "profesional" | "empresarial"
    addon_tienda: bool = False
    sucursales_extra: int = 0
    usuarios_extra_packs: int = 0


@api_router.post("/cuenta/pago/crear")
async def crear_pago_suscripcion(data: PagoCreate = PagoCreate(), user: User = Depends(require_role([UserRole.ADMIN]))):
    if not MP_ACCESS_TOKEN or MP_ACCESS_TOKEN.startswith("APP_USR-your"):
        raise HTTPException(status_code=503, detail="MercadoPago no configurado. Configure MP_ACCESS_TOKEN en .env")

    # Cancelar preferencias abandonadas (pending sin mp_payment_id = nunca se pagaron)
    await db.pagos_suscripcion.update_many(
        {"empresa_id": user.empresa_id, "estado": "pending", "mp_payment_id": {"$in": [None, ""]}},
        {"$set": {"estado": "cancelled"}},
    )

    # Bloquear solo si hay un pago pendiente con mp_payment_id (pagó con método lento, esperando acreditación)
    pago_pendiente = await db.pagos_suscripcion.find_one({
        "empresa_id": user.empresa_id,
        "estado": "pending",
        "mp_payment_id": {"$nin": [None, ""]},
    })
    if pago_pendiente:
        raise HTTPException(status_code=409, detail="Ya tenés un pago en proceso de acreditación. Puede tardar unas horas. Esperá la confirmación antes de iniciar uno nuevo.")

    # Plan tipo, tier y precio
    plan_tipo = data.plan_tipo if data.plan_tipo in ("mensual", "anual") else "mensual"
    plan_tier = data.plan_tier if data.plan_tier in ("emprendedor", "profesional", "empresarial") else "profesional"
    precio_mensual_base = await get_precio_por_tier(plan_tier)

    # Obtener suscripción para descuento y ventana check
    suscripcion = await db.suscripciones.find_one({"empresa_id": user.empresa_id})
    descuento_pct = (suscripcion or {}).get("descuento_pct", 0)
    if descuento_pct > 0:
        precio_mensual_base = round(precio_mensual_base * (1 - descuento_pct / 100))

    # Addons
    addon_tienda = bool(data.addon_tienda)
    sucursales_extra = max(0, min(int(data.sucursales_extra), 9))
    usuarios_extra_packs = max(0, int(data.usuarios_extra_packs))
    precio_addon_mensual = (
        (await get_precio_tienda() if addon_tienda else 0) +
        sucursales_extra * await get_precio_sucursal_extra() +
        usuarios_extra_packs * await get_precio_pack_usuarios()
    )
    precio_mensual = precio_mensual_base + precio_addon_mensual

    tier_labels = {"emprendedor": "Emprendedor", "profesional": "Profesional", "empresarial": "Empresarial"}
    tier_label = tier_labels[plan_tier]
    if plan_tipo == "anual":
        precio = precio_mensual * 11
        plan_nombre = f"Plan {tier_label} Anual"
        ventana_dias = 60
        meses = 12
    else:
        precio = precio_mensual
        plan_nombre = f"Plan {tier_label}"
        ventana_dias = 30
        meses = 1

    # Verificar que la suscripción esté próxima a vencer o ya vencida
    if suscripcion:
        vencimiento = suscripcion.get("fecha_vencimiento")
        if isinstance(vencimiento, str):
            vencimiento = datetime.fromisoformat(vencimiento)
        if vencimiento and not vencimiento.tzinfo:
            vencimiento = vencimiento.replace(tzinfo=timezone.utc)
        if vencimiento:
            dias_restantes = (vencimiento - datetime.now(timezone.utc)).days
            if dias_restantes > ventana_dias:
                raise HTTPException(
                    status_code=400,
                    detail=f"Tu suscripción vence en {dias_restantes} días. Podrás renovar cuando queden {ventana_dias} días o menos."
                )

    # Obtener empresa
    empresa = await db.empresas.find_one({"id": user.empresa_id})
    empresa_nombre = empresa["nombre"] if empresa else user.empresa_id
    sdk = mercadopago.SDK(MP_ACCESS_TOKEN)
    preference_data = {
        "items": [
            {
                "title": f"{plan_nombre} - {empresa_nombre}",
                "quantity": 1,
                "unit_price": precio,
                "currency_id": "ARS",
            }
        ],
        "back_urls": {
            "success": f"{FRONTEND_URL}/cuenta?pago=success",
            "failure": f"{FRONTEND_URL}/cuenta?pago=failure",
            "pending": f"{FRONTEND_URL}/cuenta?pago=pending",
        },
        **({"auto_return": "approved"} if not FRONTEND_URL.startswith("http://localhost") else {}),
        "notification_url": f"{APP_URL}/api/mercadopago/webhook",
        "external_reference": user.empresa_id,
        "statement_descriptor": await get_statement_descriptor(),
    }
    response = sdk.preference().create(preference_data)
    if response["status"] not in (200, 201):
        import logging
        logging.error(f"MercadoPago error: status={response['status']}, response={response.get('response')}")
        detail = response.get("response", {}).get("message", "Error al crear preferencia en MercadoPago")
        raise HTTPException(status_code=502, detail=f"Error MP ({response['status']}): {detail}")

    preference = response["response"]

    # Registrar pago pendiente
    pago = PagoSuscripcion(
        empresa_id=user.empresa_id,
        monto=precio,
        moneda="ARS",
        estado="pending",
        concepto=f"{plan_nombre} - {empresa_nombre}",
        mp_preference_id=preference["id"],
        plan_tipo=plan_tipo,
        plan_tier=plan_tier,
        addon_tienda=addon_tienda,
        sucursales_extra=sucursales_extra,
        usuarios_extra_packs=usuarios_extra_packs,
    )
    await db.pagos_suscripcion.insert_one(pago.dict())

    return {
        "init_point": preference["init_point"],
        "sandbox_init_point": preference.get("sandbox_init_point"),
        "preference_id": preference["id"],
    }


@api_router.post("/cuenta/suscripcion/activar")
async def activar_suscripcion_automatica(user: User = Depends(require_role([UserRole.ADMIN]))):
    """Crea un preapproval en MercadoPago para habilitar el débito automático mensual."""
    if not MP_ACCESS_TOKEN or MP_ACCESS_TOKEN.startswith("APP_USR-your"):
        raise HTTPException(status_code=503, detail="MercadoPago no configurado.")

    # Obtener datos de empresa y admin
    empresa = await db.empresas.find_one({"id": user.empresa_id})
    empresa_nombre = empresa["nombre"] if empresa else user.empresa_id
    admin = await db.users.find_one({"empresa_id": user.empresa_id, "rol": "admin"})
    payer_email = MP_TEST_PAYER_EMAIL or (admin["email"] if admin else user.email)

    nombre_base = await get_plan_nombre_suscripcion()

    # Obtener suscripción para día de facturación, plan tier y descuento
    suscripcion = await db.suscripciones.find_one({"empresa_id": user.empresa_id})
    if suscripcion and suscripcion.get("tipo_cobro") == "automatico" and suscripcion.get("mp_preapproval_id"):
        raise HTTPException(status_code=409, detail="Ya tenés el débito automático activo.")
    dia_facturacion = (suscripcion or {}).get("dia_facturacion") or min(datetime.now(timezone.utc).day, 28)
    plan_tier = (suscripcion or {}).get("plan_tier", "profesional")
    precio_mensual = await get_precio_por_tier(plan_tier)
    descuento_pct = (suscripcion or {}).get("descuento_pct", 0)
    if descuento_pct > 0:
        precio_mensual = round(precio_mensual * (1 - descuento_pct / 100))

    back_url = f"{FRONTEND_URL}/cuenta?suscripcion=authorized"
    if back_url.startswith("http://localhost") or back_url.startswith("http://127.0.0.1"):
        back_url = "https://example.com"  # placeholder para dev: MP requiere URL pública
    preapproval_data = {
        "reason": f"{nombre_base} - {empresa_nombre}",
        "auto_recurring": {
            "frequency": 1,
            "frequency_type": "months",
            "transaction_amount": precio_mensual,
            "currency_id": "ARS",
            "billing_day": dia_facturacion,
        },
        "back_url": back_url,
        "payer_email": payer_email,
        "external_reference": user.empresa_id,
        "status": "pending",
    }

    try:
        async with httpx.AsyncClient() as client_http:
            resp = await client_http.post(
                "https://api.mercadopago.com/preapproval",
                json=preapproval_data,
                headers={"Authorization": f"Bearer {MP_ACCESS_TOKEN}"},
                timeout=15,
            )
        if resp.status_code not in (200, 201):
            import logging
            logging.error(f"MP preapproval error: {resp.status_code} {resp.text}")
            raise HTTPException(status_code=502, detail=f"Error MP ({resp.status_code}): {resp.text[:500]}")
        data = resp.json()
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Error al conectar con MercadoPago: {str(e)}")

    preapproval_id = data["id"]

    # Guardar preapproval_id en la suscripción (aún no es "automatico" hasta que el cliente autorice)
    if suscripcion:
        await db.suscripciones.update_one(
            {"empresa_id": user.empresa_id},
            {"$set": {"mp_preapproval_id": preapproval_id, "tipo_cobro": "pendiente_autorizacion"}},
        )
    else:
        # Crear suscripción si no existe (edge case)
        now = datetime.now(timezone.utc)
        nueva_fecha = calcular_siguiente_vencimiento(dia_facturacion, 1, now)
        await db.suscripciones.insert_one(Suscripcion(
            empresa_id=user.empresa_id,
            plan_nombre=nombre_base,
            precio=precio_mensual,
            status=SuscripcionStatus.TRIAL,
            fecha_inicio=now,
            fecha_vencimiento=nueva_fecha,
            dia_facturacion=dia_facturacion,
            mp_preapproval_id=preapproval_id,
            tipo_cobro="pendiente_autorizacion",
        ).dict())

    return {
        "init_point": data.get("init_point"),
        "sandbox_init_point": data.get("sandbox_init_point"),
        "preapproval_id": preapproval_id,
    }


@api_router.post("/cuenta/suscripcion/cancelar")
async def cancelar_suscripcion_automatica(user: User = Depends(require_role([UserRole.ADMIN]))):
    """Cancela el débito automático (preapproval) en MercadoPago."""
    suscripcion = await db.suscripciones.find_one({"empresa_id": user.empresa_id})
    if not suscripcion or not suscripcion.get("mp_preapproval_id"):
        raise HTTPException(status_code=404, detail="No tenés un débito automático activo.")

    preapproval_id = suscripcion["mp_preapproval_id"]

    try:
        async with httpx.AsyncClient() as client_http:
            resp = await client_http.put(
                f"https://api.mercadopago.com/preapproval/{preapproval_id}",
                json={"status": "cancelled"},
                headers={"Authorization": f"Bearer {MP_ACCESS_TOKEN}"},
                timeout=15,
            )
        # 200/201 OK, también aceptamos 404 si ya fue cancelado en MP
        if resp.status_code not in (200, 201, 404):
            raise HTTPException(status_code=502, detail=f"Error MP ({resp.status_code}): {resp.json().get('message', 'Error al cancelar')}")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Error al conectar con MercadoPago: {str(e)}")

    await db.suscripciones.update_one(
        {"empresa_id": user.empresa_id},
        {"$set": {"tipo_cobro": "manual", "mp_preapproval_id": None}},
    )
    return {"ok": True, "mensaje": "Débito automático cancelado. Tu suscripción actual sigue vigente hasta su vencimiento."}


@api_router.post("/cuenta/pago/simular-aprobado")
async def simular_pago_aprobado(
    plan_tipo: str = "mensual",
    user: User = Depends(require_role([UserRole.ADMIN]))
):
    """Solo para desarrollo/testing: simula un pago aprobado y renueva la suscripción."""
    if not APP_URL.startswith("http://localhost"):
        raise HTTPException(status_code=403, detail="Solo disponible en entorno de desarrollo")

    plan_tipo = plan_tipo if plan_tipo in ("mensual", "anual") else "mensual"
    meses = 1 if plan_tipo == "mensual" else 12

    now = datetime.now(timezone.utc)
    fake_payment_id = f"TEST-{int(now.timestamp())}"
    precio_mensual = await get_precio_suscripcion()
    nombre_base = await get_plan_nombre_suscripcion()
    precio = precio_mensual if plan_tipo == "mensual" else precio_mensual * 11
    plan_nombre = nombre_base if plan_tipo == "mensual" else f"{nombre_base} Anual"

    empresa = await db.empresas.find_one({"id": user.empresa_id})
    empresa_nombre = empresa["nombre"] if empresa else user.empresa_id

    # Cancelar pendientes abandonados
    await db.pagos_suscripcion.update_many(
        {"empresa_id": user.empresa_id, "estado": "pending", "mp_payment_id": {"$in": [None, ""]}},
        {"$set": {"estado": "cancelled"}},
    )

    suscripcion = await db.suscripciones.find_one({"empresa_id": user.empresa_id})
    if suscripcion:
        base, nueva_fecha = _aplicar_renovacion(suscripcion, meses, now)
        await db.suscripciones.update_one(
            {"empresa_id": user.empresa_id},
            {"$set": {
                "status": SuscripcionStatus.ACTIVA,
                "fecha_vencimiento": nueva_fecha,
                "plan_tipo": plan_tipo,
                "fue_pagada": True,
                "plan_nombre": plan_nombre,
                "precio": precio,
            }},
        )
    else:
        dia_facturacion = min(now.day, 28)
        base = now
        nueva_fecha = calcular_siguiente_vencimiento(dia_facturacion, meses, now)
        await db.suscripciones.insert_one(Suscripcion(
            empresa_id=user.empresa_id,
            plan_nombre=plan_nombre,
            precio=precio,
            status=SuscripcionStatus.ACTIVA,
            fecha_inicio=now,
            fecha_vencimiento=nueva_fecha,
            dia_facturacion=dia_facturacion,
            plan_tipo=plan_tipo,
            fue_pagada=True,
        ).dict())

    # Registrar el pago simulado
    pago = PagoSuscripcion(
        empresa_id=user.empresa_id,
        monto=precio,
        moneda="ARS",
        estado="approved",
        concepto=f"[TEST] {plan_nombre} - {empresa_nombre}",
        mp_payment_id=fake_payment_id,
        periodo_inicio=calcular_periodo_inicio(dia_facturacion, meses, nueva_fecha),
        periodo_fin=nueva_fecha,
        plan_tipo=plan_tipo,
    )
    await db.pagos_suscripcion.insert_one(pago.dict())

    return {"ok": True, "nueva_fecha_vencimiento": nueva_fecha.isoformat()}


# ─── Helpers internos del webhook ────────────────────────────────────────────

async def _procesar_pago_aprobado(empresa_id: str, payment_id: str, monto: float,
                                   plan_tipo_pago: str = "mensual", origen: str = "manual",
                                   preapproval_id: Optional[str] = None,
                                   plan_tier: Optional[str] = None,
                                   addon_tienda: bool = False,
                                   sucursales_extra: int = 0,
                                   usuarios_extra_packs: int = 0):
    """Aplica la renovación de suscripción cuando un pago es aprobado."""
    meses = 1 if plan_tipo_pago == "mensual" else 12
    suscripcion = await db.suscripciones.find_one({"empresa_id": empresa_id})
    now = datetime.now(timezone.utc)
    tier_efectivo = plan_tier or (suscripcion.get("plan_tier") if suscripcion else "profesional") or "profesional"
    tier_labels = {"emprendedor": "Emprendedor", "profesional": "Profesional", "empresarial": "Empresarial"}
    tier_label = tier_labels.get(tier_efectivo, "Profesional")
    nuevo_plan_nombre = f"Plan {tier_label}" if plan_tipo_pago == "mensual" else f"Plan {tier_label} Anual"
    if suscripcion:
        base, nueva_fecha = _aplicar_renovacion(suscripcion, meses, now)
        # Calcular modules_extra para incluir/excluir tienda
        existing_modules_extra = list(suscripcion.get("modules_extra", []))
        if addon_tienda and "tienda" not in existing_modules_extra:
            existing_modules_extra.append("tienda")
        elif not addon_tienda and "tienda" in existing_modules_extra:
            existing_modules_extra.remove("tienda")
        update_fields = {
            "status": SuscripcionStatus.ACTIVA,
            "fecha_vencimiento": nueva_fecha,
            "plan_tipo": plan_tipo_pago,
            "plan_tier": tier_efectivo,
            "fue_pagada": True,
            "plan_nombre": nuevo_plan_nombre,
            "precio": monto,
            "addon_tienda": addon_tienda,
            "sucursales_extra": sucursales_extra,
            "usuarios_extra_packs": usuarios_extra_packs,
            "modules_extra": existing_modules_extra,
        }
        # Si es preapproval, marcar como automático
        if preapproval_id:
            update_fields["tipo_cobro"] = "automatico"
            update_fields["mp_preapproval_id"] = preapproval_id
        await db.suscripciones.update_one({"empresa_id": empresa_id}, {"$set": update_fields})
        dia_sus = suscripcion.get("dia_facturacion") or min(base.day, 28)
        await db.pagos_suscripcion.update_one(
            {"empresa_id": empresa_id, "mp_payment_id": payment_id},
            {"$set": {"periodo_inicio": calcular_periodo_inicio(dia_sus, meses, nueva_fecha), "periodo_fin": nueva_fecha}},
        )
    else:
        dia_facturacion = min(now.day, 28)
        nueva_fecha = calcular_siguiente_vencimiento(dia_facturacion, meses, now)
        suscripcion_nueva = Suscripcion(
            empresa_id=empresa_id,
            plan_nombre=nuevo_plan_nombre,
            precio=monto,
            status=SuscripcionStatus.ACTIVA,
            fecha_inicio=now,
            fecha_vencimiento=nueva_fecha,
            dia_facturacion=dia_facturacion,
            plan_tipo=plan_tipo_pago,
            plan_tier=tier_efectivo,
            fue_pagada=True,
            tipo_cobro="automatico" if preapproval_id else "manual",
            mp_preapproval_id=preapproval_id,
        )
        await db.suscripciones.insert_one(suscripcion_nueva.dict())


# Webhook de MercadoPago (sin autenticación JWT)
@app.post("/api/mercadopago/webhook")
async def mp_webhook(request: Request):
    try:
        body = await request.json()
    except Exception:
        return {"status": "ok"}

    if not MP_ACCESS_TOKEN or MP_ACCESS_TOKEN.startswith("APP_USR-your"):
        return {"status": "ok"}

    event_type = body.get("type", "")

    # ── Evento: cobro automático de suscripción ────────────────────────────────
    if event_type == "subscription_authorized_payment":
        authorized_payment_id = str(body.get("data", {}).get("id", ""))
        if not authorized_payment_id:
            return {"status": "ok"}
        try:
            async with httpx.AsyncClient() as client_http:
                resp = await client_http.get(
                    f"https://api.mercadopago.com/v1/subscription_authorized_payments/{authorized_payment_id}",
                    headers={"Authorization": f"Bearer {MP_ACCESS_TOKEN}"},
                    timeout=10,
                )
            if resp.status_code != 200:
                return {"status": "ok"}
            auth_data = resp.json()
        except Exception:
            return {"status": "ok"}

        preapproval_id = auth_data.get("preapproval_id", "")
        payment_info = auth_data.get("payment", {})
        payment_id = str(payment_info.get("id", ""))
        estado_pago = payment_info.get("status", "")
        monto = float(auth_data.get("transaction_amount", payment_info.get("transaction_amount", 0)))

        # Buscar empresa por preapproval_id
        suscripcion = await db.suscripciones.find_one({"mp_preapproval_id": preapproval_id})
        if not suscripcion:
            return {"status": "ok"}
        empresa_id = suscripcion["empresa_id"]

        empresa = await db.empresas.find_one({"id": empresa_id})
        empresa_nombre = empresa["nombre"] if empresa else empresa_id

        # Registrar el pago si no existe
        existing = await db.pagos_suscripcion.find_one({"mp_payment_id": payment_id}) if payment_id else None
        if not existing:
            pago = PagoSuscripcion(
                empresa_id=empresa_id,
                monto=monto,
                moneda="ARS",
                estado=estado_pago if estado_pago else "approved",
                concepto=f"{SUSCRIPCION_PLAN_NOMBRE} Débito Automático - {empresa_nombre}",
                mp_payment_id=payment_id or authorized_payment_id,
                mp_preapproval_id=preapproval_id,
                origen="preapproval",
                plan_tipo="mensual",
            )
            await db.pagos_suscripcion.insert_one(pago.dict())

        if estado_pago in ("approved", "") or not estado_pago:
            await _procesar_pago_aprobado(
                empresa_id=empresa_id,
                payment_id=payment_id or authorized_payment_id,
                monto=monto,
                plan_tipo_pago="mensual",
                origen="preapproval",
                preapproval_id=preapproval_id,
            )
        return {"status": "ok"}

    # ── Evento: cambio de estado del preapproval ───────────────────────────────
    if event_type == "subscription_preapproval":
        preapproval_id = str(body.get("data", {}).get("id", ""))
        if not preapproval_id:
            return {"status": "ok"}
        try:
            async with httpx.AsyncClient() as client_http:
                resp = await client_http.get(
                    f"https://api.mercadopago.com/preapproval/{preapproval_id}",
                    headers={"Authorization": f"Bearer {MP_ACCESS_TOKEN}"},
                    timeout=10,
                )
            if resp.status_code != 200:
                return {"status": "ok"}
            pa_data = resp.json()
        except Exception:
            return {"status": "ok"}

        pa_status = pa_data.get("status", "")
        # Si el cliente canceló desde MP, actualizar nuestra BD
        if pa_status in ("cancelled", "paused"):
            await db.suscripciones.update_many(
                {"mp_preapproval_id": preapproval_id},
                {"$set": {"tipo_cobro": "manual", "mp_preapproval_id": None}},
            )
        # Si fue autorizado (cliente aprobó el preapproval por primera vez)
        elif pa_status == "authorized":
            suscripcion = await db.suscripciones.find_one({"mp_preapproval_id": preapproval_id})
            if suscripcion:
                await db.suscripciones.update_one(
                    {"mp_preapproval_id": preapproval_id},
                    {"$set": {"tipo_cobro": "automatico"}},
                )
        return {"status": "ok"}

    # ── Evento: pago único (comportamiento previo) ─────────────────────────────
    if event_type != "payment":
        return {"status": "ok"}

    payment_id = str(body.get("data", {}).get("id", ""))
    if not payment_id:
        return {"status": "ok"}

    # Consultar detalle del pago a la API de MP
    try:
        async with httpx.AsyncClient() as client_http:
            resp = await client_http.get(
                f"https://api.mercadopago.com/v1/payments/{payment_id}",
                headers={"Authorization": f"Bearer {MP_ACCESS_TOKEN}"},
                timeout=10,
            )
        if resp.status_code != 200:
            return {"status": "ok"}
        payment_data = resp.json()
    except Exception:
        return {"status": "ok"}

    empresa_id = payment_data.get("external_reference")
    estado = payment_data.get("status")  # approved, rejected, cancelled, pending
    monto = float(payment_data.get("transaction_amount", 0))

    if not empresa_id:
        return {"status": "ok"}

    # Actualizar o crear registro de pago
    existing_pago = await db.pagos_suscripcion.find_one({
        "empresa_id": empresa_id,
        "mp_payment_id": payment_id,
    })
    if not existing_pago:
        # Buscar pago pendiente por preference_id
        pref_id = str(payment_data.get("order", {}).get("id", "") or
                      payment_data.get("preference_id", ""))
        pago_doc = await db.pagos_suscripcion.find_one({
            "empresa_id": empresa_id,
            "mp_preference_id": pref_id,
            "estado": "pending",
        })
        if pago_doc:
            await db.pagos_suscripcion.update_one(
                {"id": pago_doc["id"]},
                {"$set": {"estado": estado, "mp_payment_id": payment_id}}
            )
        else:
            empresa = await db.empresas.find_one({"id": empresa_id})
            empresa_nombre = empresa["nombre"] if empresa else empresa_id
            pago = PagoSuscripcion(
                empresa_id=empresa_id,
                monto=monto,
                moneda="ARS",
                estado=estado,
                concepto=f"{SUSCRIPCION_PLAN_NOMBRE} - {empresa_nombre}",
                mp_payment_id=payment_id,
            )
            await db.pagos_suscripcion.insert_one(pago.dict())
    else:
        await db.pagos_suscripcion.update_one(
            {"id": existing_pago["id"]},
            {"$set": {"estado": estado}}
        )

    # Si el pago fue aprobado → extender suscripción
    if estado == "approved":
        pago_reg = await db.pagos_suscripcion.find_one({"empresa_id": empresa_id, "mp_payment_id": payment_id})
        if not pago_reg:
            pago_reg = await db.pagos_suscripcion.find_one({"empresa_id": empresa_id, "mp_preference_id": {"$exists": True}, "estado": "approved"})
        pr = pago_reg or {}
        await _procesar_pago_aprobado(
            empresa_id=empresa_id,
            payment_id=payment_id,
            monto=monto,
            plan_tipo_pago=pr.get("plan_tipo", "mensual"),
            plan_tier=pr.get("plan_tier"),
            addon_tienda=bool(pr.get("addon_tienda", False)),
            sucursales_extra=int(pr.get("sucursales_extra", 0)),
            usuarios_extra_packs=int(pr.get("usuarios_extra_packs", 0)),
        )

    return {"status": "ok"}

# ─────────────────────────────────────────────
# OWNER (System Admin) routes
# ─────────────────────────────────────────────

class OwnerLoginData(BaseModel):
    username: str
    password: str

class SuscripcionUpdate(BaseModel):
    status: Optional[SuscripcionStatus] = None
    fecha_vencimiento: Optional[datetime] = None
    plan_nombre: Optional[str] = None
    plan_tier: Optional[str] = None
    precio: Optional[float] = None
    dias_extra: Optional[int] = None
    descuento_pct: Optional[int] = None
    dia_facturacion: Optional[int] = None

class ModulosUpdate(BaseModel):
    modules_extra: Optional[List[str]] = None
    modules_removidos: Optional[List[str]] = None

class PagoManual(BaseModel):
    monto: float
    concepto: str
    plan_tipo: str = "mensual"  # "mensual" | "anual"
    fecha_pago: Optional[datetime] = None

class ClienteDatosUpdate(BaseModel):
    empresa_nombre: Optional[str] = None
    admin_nombre: Optional[str] = None
    admin_email: Optional[str] = None

owner_router = APIRouter(prefix="/owner")

def create_owner_token():
    payload = {
        "sub": "owner",
        "role": "owner",
        "exp": datetime.now(timezone.utc) + timedelta(hours=24),
    }
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)

def verify_owner_token(credentials: HTTPAuthorizationCredentials = Depends(security)):
    try:
        payload = jwt.decode(credentials.credentials, SECRET_KEY, algorithms=[ALGORITHM])
        if payload.get("role") != "owner":
            raise HTTPException(status_code=403, detail="Acceso denegado")
        return payload
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expirado")
    except Exception:
        raise HTTPException(status_code=401, detail="Token inválido")

@owner_router.post("/login")
async def owner_login(data: OwnerLoginData):
    if data.username != OWNER_USERNAME or data.password != OWNER_PASSWORD:
        raise HTTPException(status_code=401, detail="Credenciales incorrectas")
    token = create_owner_token()
    return {"access_token": token, "token_type": "bearer"}

@owner_router.post("/impersonate/{empresa_id}")
async def owner_impersonate(empresa_id: str, _=Depends(verify_owner_token)):
    empresa = await db.empresas.find_one({"id": empresa_id})
    if not empresa:
        raise HTTPException(status_code=404, detail="Empresa no encontrada")

    admin = await db.users.find_one({"empresa_id": empresa_id, "rol": "admin", "activo": True})
    if not admin:
        raise HTTPException(status_code=404, detail="No se encontró usuario admin activo para esta empresa")

    access_token = create_access_token(
        data={"sub": admin["id"], "empresa_id": admin["empresa_id"]},
        expires_delta=timedelta(minutes=await get_empresa_session_duration(empresa_id)),
    )
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "empresa_nombre": empresa["nombre"],
    }

@owner_router.get("/stats")
async def owner_stats(_=Depends(verify_owner_token)):
    total = await db.empresas.count_documents({})
    activas = await db.suscripciones.count_documents({"status": SuscripcionStatus.ACTIVA})
    trial = await db.suscripciones.count_documents({"status": SuscripcionStatus.TRIAL})
    vencidas = await db.suscripciones.count_documents({"status": SuscripcionStatus.VENCIDA})
    suspendidas = await db.suscripciones.count_documents({"status": SuscripcionStatus.SUSPENDIDA})
    pagos = await db.pagos_suscripcion.find({"estado": "approved"}).to_list(10000)
    total_recaudado = sum(p.get("monto", 0) for p in pagos)
    alertas_sin_leer = await db.notificaciones.count_documents({"leida": False})
    return {
        "total_clientes": total,
        "activas": activas,
        "trial": trial,
        "vencidas": vencidas,
        "suspendidas": suspendidas,
        "total_recaudado": total_recaudado,
        "alertas_sin_leer": alertas_sin_leer,
    }

def _calc_dias_restantes(suscripcion: dict) -> int:
    if not suscripcion:
        return 0
    vencimiento = suscripcion.get("fecha_vencimiento")
    if isinstance(vencimiento, str):
        vencimiento = datetime.fromisoformat(vencimiento)
    if vencimiento and not vencimiento.tzinfo:
        vencimiento = vencimiento.replace(tzinfo=timezone.utc)
    if not vencimiento:
        return 0
    return max(0, (vencimiento - datetime.now(timezone.utc)).days)

@owner_router.post("/clientes")
async def owner_create_cliente(data: OwnerCreateCliente, _=Depends(verify_owner_token)):
    existing = await db.users.find_one({"email": data.admin_email.strip().lower()})
    if existing:
        raise HTTPException(status_code=400, detail="El email ya está registrado")

    empresa = Empresa(nombre=data.empresa_nombre, email_verificado=True)
    await db.empresas.insert_one(empresa.dict())

    hashed_password = bcrypt.hash(data.admin_password)
    user = User(empresa_id=empresa.id, nombre=data.admin_nombre, email=data.admin_email.strip().lower(), rol=UserRole.ADMIN)
    user_doc = user.dict()
    user_doc['password'] = hashed_password
    await db.users.insert_one(user_doc)

    config = Configuration(empresa_id=empresa.id, company_name=data.empresa_nombre)
    await db.configuration.insert_one(config.dict())

    trial_inicio = datetime.now(timezone.utc)
    trial_fin = trial_inicio + timedelta(days=await get_trial_dias())
    suscripcion = Suscripcion(
        empresa_id=empresa.id,
        plan_nombre=await get_plan_nombre_suscripcion(),
        precio=await get_precio_suscripcion(),
        status=SuscripcionStatus.TRIAL,
        fecha_inicio=trial_inicio,
        fecha_vencimiento=trial_fin,
        dia_facturacion=min(trial_fin.day, 28),
        plan_tipo="mensual",
        plan_tier="empresarial",
    )
    await db.suscripciones.insert_one(suscripcion.dict())

    default_branch = Branch(empresa_id=empresa.id, nombre="Sucursal Principal", direccion="")
    await db.branches.insert_one(default_branch.dict())

    for cat_nombre in ["General", "Alimentos", "Bebidas", "Limpieza"]:
        await db.categories.insert_one(Category(empresa_id=empresa.id, nombre=cat_nombre).dict())

    return {"id": empresa.id, "nombre": empresa.nombre, "email": data.admin_email}

@owner_router.get("/clientes")
async def owner_get_clientes(_=Depends(verify_owner_token)):
    empresas = await db.empresas.find({}).sort("created_at", -1).to_list(1000)
    result = []
    for emp in empresas:
        suscripcion = await db.suscripciones.find_one({"empresa_id": emp["id"]})
        admin = await db.users.find_one({"empresa_id": emp["id"], "rol": "admin"})
        pagos_count = await db.pagos_suscripcion.count_documents(
            {"empresa_id": emp["id"], "estado": "approved"}
        )
        dias_restantes = _calc_dias_restantes(suscripcion)
        # Convert ObjectId and datetime for JSON serialization
        sus_data = None
        if suscripcion:
            sus_data = {k: v for k, v in suscripcion.items() if k != "_id"}
        result.append({
            "id": emp["id"],
            "nombre": emp["nombre"],
            "activo": emp.get("activo", True),
            "created_at": emp.get("created_at"),
            "admin_email": admin["email"] if admin else None,
            "admin_nombre": admin["nombre"] if admin else None,
            "suscripcion": sus_data,
            "dias_restantes": dias_restantes,
            "pagos_aprobados": pagos_count,
        })
    return result

@owner_router.get("/clientes/{empresa_id}")
async def owner_get_cliente(empresa_id: str, _=Depends(verify_owner_token)):
    emp = await db.empresas.find_one({"id": empresa_id})
    if not emp:
        raise HTTPException(status_code=404, detail="Empresa no encontrada")
    suscripcion = await db.suscripciones.find_one({"empresa_id": empresa_id})
    admin = await db.users.find_one({"empresa_id": empresa_id, "rol": "admin"})
    pagos = await db.pagos_suscripcion.find(
        {"empresa_id": empresa_id}
    ).sort("fecha", -1).to_list(100)
    dias_restantes = _calc_dias_restantes(suscripcion)
    sus_data = {k: v for k, v in suscripcion.items() if k != "_id"} if suscripcion else None
    pagos_data = [{k: v for k, v in p.items() if k != "_id"} for p in pagos]
    plan_tier = suscripcion.get("plan_tier", "profesional") if suscripcion else "profesional"
    modules_extra = suscripcion.get("modules_extra", []) if suscripcion else []
    modules_removidos = suscripcion.get("modules_removidos", []) if suscripcion else []
    sucursales_docs = await db.branches.find(
        {"empresa_id": empresa_id, "activo": True}
    ).sort("created_at", 1).to_list(100)
    sucursales = [{"id": s["id"], "nombre": s["nombre"]} for s in sucursales_docs]
    comprobantes_limite_mensual = LIMITE_COMPROBANTES_MENSUAL.get(plan_tier)
    comprobantes_usados_mes = await _contar_comprobantes_mes(empresa_id) if comprobantes_limite_mensual is not None else None
    return {
        "id": emp["id"],
        "nombre": emp["nombre"],
        "activo": emp.get("activo", True),
        "created_at": emp.get("created_at"),
        "admin_email": admin["email"] if admin else None,
        "admin_nombre": admin["nombre"] if admin else None,
        "suscripcion": sus_data,
        "dias_restantes": dias_restantes,
        "pagos": pagos_data,
        "plan_tier": plan_tier,
        "modules_extra": modules_extra,
        "modules_removidos": modules_removidos,
        "modules_activos": calcular_modules_activos(plan_tier, modules_extra, modules_removidos),
        "comprobantes_limite_mensual": comprobantes_limite_mensual,
        "comprobantes_usados_mes": comprobantes_usados_mes,
        "sucursales_activas": len(sucursales),
        "sucursales": sucursales,
    }

@owner_router.put("/clientes/{empresa_id}/suscripcion")
async def owner_update_suscripcion(
    empresa_id: str, data: SuscripcionUpdate, _=Depends(verify_owner_token)
):
    emp = await db.empresas.find_one({"id": empresa_id})
    if not emp:
        raise HTTPException(status_code=404, detail="Empresa no encontrada")
    suscripcion = await db.suscripciones.find_one({"empresa_id": empresa_id})
    update = {}

    if data.status is not None:
        update["status"] = data.status
    if data.plan_nombre is not None:
        update["plan_nombre"] = data.plan_nombre
    if data.plan_tier is not None and data.plan_tier in PLAN_MODULES:
        update["plan_tier"] = data.plan_tier
    if data.precio is not None:
        update["precio"] = data.precio
    if data.descuento_pct is not None:
        update["descuento_pct"] = max(0, min(100, data.descuento_pct))
    if data.dia_facturacion is not None:
        update["dia_facturacion"] = max(1, min(28, data.dia_facturacion))
    if data.dias_extra and data.dias_extra > 0:
        if suscripcion:
            vencimiento = suscripcion.get("fecha_vencimiento")
            if isinstance(vencimiento, str):
                vencimiento = datetime.fromisoformat(vencimiento)
            if vencimiento and not vencimiento.tzinfo:
                vencimiento = vencimiento.replace(tzinfo=timezone.utc)
        else:
            vencimiento = None
        now = datetime.now(timezone.utc)
        base = vencimiento if vencimiento and vencimiento > now else now
        update["fecha_vencimiento"] = base + timedelta(days=data.dias_extra)
        if not data.status:
            update["status"] = SuscripcionStatus.ACTIVA
    elif data.fecha_vencimiento is not None:
        update["fecha_vencimiento"] = data.fecha_vencimiento
    if update:
        if suscripcion:
            await db.suscripciones.update_one({"empresa_id": empresa_id}, {"$set": update})
        else:
            now = datetime.now(timezone.utc)
            fv = update.get("fecha_vencimiento", now + timedelta(days=await get_trial_dias()))
            dia_fact = update.get("dia_facturacion") or min(fv.day if hasattr(fv, "day") else now.day, 28)
            nueva = Suscripcion(
                empresa_id=empresa_id,
                plan_nombre=update.get("plan_nombre", SUSCRIPCION_PLAN_NOMBRE),
                precio=update.get("precio", SUSCRIPCION_PRECIO),
                status=update.get("status", SuscripcionStatus.ACTIVA),
                fecha_inicio=now,
                fecha_vencimiento=fv,
                dia_facturacion=dia_fact,
            )
            await db.suscripciones.insert_one(nueva.dict())
    return {"message": "Suscripción actualizada"}

@owner_router.post("/clientes/{empresa_id}/pago")
async def owner_registrar_pago(
    empresa_id: str, data: PagoManual, _=Depends(verify_owner_token)
):
    emp = await db.empresas.find_one({"id": empresa_id})
    if not emp:
        raise HTTPException(status_code=404, detail="Empresa no encontrada")
    plan_tipo = data.plan_tipo if data.plan_tipo in ("mensual", "anual") else "mensual"
    meses = 1 if plan_tipo == "mensual" else 12
    now = datetime.now(timezone.utc)
    fecha_pago = data.fecha_pago.replace(tzinfo=timezone.utc) if data.fecha_pago and not data.fecha_pago.tzinfo else (data.fecha_pago or now)
    pago = PagoSuscripcion(
        empresa_id=empresa_id,
        monto=data.monto,
        moneda="ARS",
        estado="approved",
        concepto=data.concepto,
        plan_tipo=plan_tipo,
        fecha=fecha_pago,
    )
    await db.pagos_suscripcion.insert_one(pago.dict())
    suscripcion = await db.suscripciones.find_one({"empresa_id": empresa_id})
    if suscripcion:
        base, nueva_fecha = _aplicar_renovacion(suscripcion, meses, fecha_pago)
        await db.suscripciones.update_one(
            {"empresa_id": empresa_id},
            {"$set": {
                "status": SuscripcionStatus.ACTIVA,
                "fecha_vencimiento": nueva_fecha,
                "plan_tipo": plan_tipo,
                "fue_pagada": True,
            }}
        )
        dia_sus = suscripcion.get("dia_facturacion") or min(base.day, 28)
        await db.pagos_suscripcion.update_one(
            {"id": pago.id},
            {"$set": {"periodo_inicio": calcular_periodo_inicio(dia_sus, meses, nueva_fecha), "periodo_fin": nueva_fecha}}
        )
    else:
        dia_facturacion = min(fecha_pago.day, 28)
        nueva_fecha = calcular_siguiente_vencimiento(dia_facturacion, meses, fecha_pago)
        nueva_sus = Suscripcion(
            empresa_id=empresa_id,
            plan_nombre=await get_plan_nombre_suscripcion(),
            precio=data.monto,
            status=SuscripcionStatus.ACTIVA,
            fecha_inicio=fecha_pago,
            fecha_vencimiento=nueva_fecha,
            dia_facturacion=dia_facturacion,
            plan_tipo=plan_tipo,
        )
        await db.suscripciones.insert_one(nueva_sus.dict())
    return {"message": "Pago registrado y suscripción renovada"}

@owner_router.delete("/clientes/{empresa_id}/pago/{pago_id}")
async def owner_eliminar_pago(empresa_id: str, pago_id: str, _=Depends(verify_owner_token)):
    pago = await db.pagos_suscripcion.find_one({"id": pago_id, "empresa_id": empresa_id})
    if not pago:
        raise HTTPException(status_code=404, detail="Pago no encontrado")
    # Verificar que sea el último pago
    ultimo = await db.pagos_suscripcion.find_one(
        {"empresa_id": empresa_id},
        sort=[("fecha", -1)]
    )
    if not ultimo or ultimo["id"] != pago_id:
        raise HTTPException(status_code=400, detail="Solo se puede eliminar el último pago registrado")
    await db.pagos_suscripcion.delete_one({"id": pago_id})
    # Rollback: revertir el vencimiento al inicio del período del pago eliminado
    suscripcion = await db.suscripciones.find_one({"empresa_id": empresa_id})
    if suscripcion:
        periodo_inicio = pago.get("periodo_inicio")
        if isinstance(periodo_inicio, str):
            periodo_inicio = datetime.fromisoformat(periodo_inicio)
        if periodo_inicio and not periodo_inicio.tzinfo:
            periodo_inicio = periodo_inicio.replace(tzinfo=timezone.utc)
        now = datetime.now(timezone.utc)
        # Verificar si quedan otros pagos aprobados
        pagos_restantes = await db.pagos_suscripcion.count_documents({"empresa_id": empresa_id, "estado": "approved"})
        if periodo_inicio:
            nuevo_status = SuscripcionStatus.ACTIVA if periodo_inicio > now else (
                SuscripcionStatus.TRIAL if pagos_restantes == 0 and suscripcion.get("status") == SuscripcionStatus.TRIAL else SuscripcionStatus.VENCIDA
            )
            await db.suscripciones.update_one(
                {"empresa_id": empresa_id},
                {"$set": {"fecha_vencimiento": periodo_inicio, "status": nuevo_status, "fue_pagada": pagos_restantes > 0}}
            )
    return {"message": "Pago eliminado y suscripción revertida"}

@owner_router.post("/clientes/{empresa_id}/suscripcion/cancelar-preapproval")
async def owner_cancelar_preapproval(empresa_id: str, _=Depends(verify_owner_token)):
    """Cancela el débito automático de un cliente desde el panel owner."""
    suscripcion = await db.suscripciones.find_one({"empresa_id": empresa_id})
    if not suscripcion or not suscripcion.get("mp_preapproval_id"):
        raise HTTPException(status_code=404, detail="Este cliente no tiene débito automático activo.")

    preapproval_id = suscripcion["mp_preapproval_id"]
    try:
        async with httpx.AsyncClient() as client_http:
            resp = await client_http.put(
                f"https://api.mercadopago.com/preapproval/{preapproval_id}",
                json={"status": "cancelled"},
                headers={"Authorization": f"Bearer {MP_ACCESS_TOKEN}"},
                timeout=15,
            )
        if resp.status_code not in (200, 201, 404):
            raise HTTPException(status_code=502, detail=f"Error MP ({resp.status_code}): No se pudo cancelar el preapproval")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Error al conectar con MercadoPago: {str(e)}")

    await db.suscripciones.update_one(
        {"empresa_id": empresa_id},
        {"$set": {"tipo_cobro": "manual", "mp_preapproval_id": None}},
    )
    return {"ok": True, "mensaje": "Débito automático cancelado correctamente."}

@owner_router.put("/clientes/{empresa_id}/modulos")
async def owner_update_modulos(
    empresa_id: str, data: ModulosUpdate, _=Depends(verify_owner_token)
):
    """Reemplaza los overrides de módulos de un cliente (extra y removidos)."""
    emp = await db.empresas.find_one({"id": empresa_id})
    if not emp:
        raise HTTPException(status_code=404, detail="Empresa no encontrada")
    update = {}
    if data.modules_extra is not None:
        invalid = [m for m in data.modules_extra if m not in MODULES]
        if invalid:
            raise HTTPException(status_code=400, detail=f"Módulos inválidos: {invalid}")
        update["modules_extra"] = data.modules_extra
    if data.modules_removidos is not None:
        invalid = [m for m in data.modules_removidos if m not in MODULES]
        if invalid:
            raise HTTPException(status_code=400, detail=f"Módulos inválidos: {invalid}")
        update["modules_removidos"] = data.modules_removidos
    if update:
        suscripcion = await db.suscripciones.find_one({"empresa_id": empresa_id})
        if suscripcion:
            await db.suscripciones.update_one({"empresa_id": empresa_id}, {"$set": update})
        else:
            raise HTTPException(status_code=404, detail="La empresa no tiene suscripción aún")
    return {"ok": True, "mensaje": "Módulos actualizados"}


@owner_router.get("/modulos")
async def owner_get_modulos_catalogo(_=Depends(verify_owner_token)):
    """Devuelve el catálogo completo de módulos y los módulos por plan."""
    return {
        "modules": MODULES,
        "plan_modules": PLAN_MODULES,
    }


@owner_router.delete("/clientes/{empresa_id}")
async def owner_delete_cliente(empresa_id: str, _=Depends(verify_owner_token)):
    empresa = await db.empresas.find_one({"id": empresa_id})
    if not empresa:
        raise HTTPException(status_code=404, detail="Empresa no encontrada")
    collections = [
        db.products, db.branch_products, db.categories, db.branches,
        db.users, db.configuration, db.suscripciones, db.pagos_suscripcion,
        db.notificaciones, db.sales, db.sale_returns, db.cash_sessions,
        db.cash_movements, db.compras, db.proveedores, db.afip_config,
    ]
    for col in collections:
        await col.delete_many({"empresa_id": empresa_id})
    await db.empresas.delete_one({"id": empresa_id})
    return {"ok": True}

@owner_router.put("/clientes/{empresa_id}/activo")
async def owner_toggle_empresa(empresa_id: str, _=Depends(verify_owner_token)):
    emp = await db.empresas.find_one({"id": empresa_id})
    if not emp:
        raise HTTPException(status_code=404, detail="Empresa no encontrada")
    new_status = not emp.get("activo", True)
    await db.empresas.update_one({"id": empresa_id}, {"$set": {"activo": new_status}})
    if not new_status:
        # Guardar el status actual antes de suspender para poder restaurarlo
        sus = await db.suscripciones.find_one({"empresa_id": empresa_id})
        prev_status = sus.get("status") if sus else None
        await db.suscripciones.update_one(
            {"empresa_id": empresa_id},
            {"$set": {"status": SuscripcionStatus.SUSPENDIDA, "status_antes_suspension": prev_status}}
        )
    else:
        # Al re-activar: restaurar el status anterior si no venció
        sus = await db.suscripciones.find_one({"empresa_id": empresa_id})
        if sus and sus.get("status") == SuscripcionStatus.SUSPENDIDA:
            vencimiento = sus.get("fecha_vencimiento")
            if isinstance(vencimiento, str):
                vencimiento = datetime.fromisoformat(vencimiento)
            if vencimiento and not vencimiento.tzinfo:
                vencimiento = vencimiento.replace(tzinfo=timezone.utc)
            now = datetime.now(timezone.utc)
            if vencimiento and vencimiento > now:
                status_previo = sus.get("status_antes_suspension")
                nuevo_status = status_previo if status_previo in (SuscripcionStatus.TRIAL, SuscripcionStatus.ACTIVA) else SuscripcionStatus.ACTIVA
            else:
                nuevo_status = SuscripcionStatus.VENCIDA
            await db.suscripciones.update_one(
                {"empresa_id": empresa_id},
                {"$set": {"status": nuevo_status}}
            )
    return {"activo": new_status, "message": f"Empresa {'activada' if new_status else 'suspendida'}"}

@owner_router.put("/clientes/{empresa_id}/datos")
async def owner_update_cliente_datos(empresa_id: str, data: ClienteDatosUpdate, _=Depends(verify_owner_token)):
    emp = await db.empresas.find_one({"id": empresa_id})
    if not emp:
        raise HTTPException(status_code=404, detail="Empresa no encontrada")
    if data.empresa_nombre is not None:
        nombre = data.empresa_nombre.strip()
        if not nombre:
            raise HTTPException(status_code=400, detail="El nombre de la empresa no puede estar vacío")
        await db.empresas.update_one({"id": empresa_id}, {"$set": {"nombre": nombre}})
    if data.admin_nombre is not None or data.admin_email is not None:
        admin = await db.users.find_one({"empresa_id": empresa_id, "rol": "admin"})
        if not admin:
            raise HTTPException(status_code=404, detail="Administrador no encontrado")
        admin_update = {}
        if data.admin_nombre is not None:
            nombre_admin = data.admin_nombre.strip()
            if not nombre_admin:
                raise HTTPException(status_code=400, detail="El nombre del administrador no puede estar vacío")
            admin_update["nombre"] = nombre_admin
        if data.admin_email is not None:
            email = data.admin_email.strip().lower()
            if not email:
                raise HTTPException(status_code=400, detail="El email no puede estar vacío")
            existing = await db.users.find_one({"email": email, "id": {"$ne": admin["id"]}})
            if existing:
                raise HTTPException(status_code=400, detail="El email ya está en uso por otro usuario")
            admin_update["email"] = email
        if admin_update:
            await db.users.update_one({"id": admin["id"]}, {"$set": admin_update})
    return {"message": "Datos actualizados correctamente"}

@owner_router.get("/clientes/{empresa_id}/config")
async def owner_get_empresa_config(empresa_id: str, _=Depends(verify_owner_token)):
    empresa = await db.empresas.find_one({"id": empresa_id})
    if not empresa:
        raise HTTPException(status_code=404, detail="Empresa no encontrada")
    config = await db.configuration.find_one({"empresa_id": empresa_id})
    if not config:
        default_config = Configuration(empresa_id=empresa_id)
        await db.configuration.insert_one(default_config.dict())
        return default_config.dict()
    config.pop("_id", None)
    return config

@owner_router.put("/clientes/{empresa_id}/config")
async def owner_update_empresa_config(empresa_id: str, config_data: ConfigurationUpdate, _=Depends(verify_owner_token)):
    empresa = await db.empresas.find_one({"id": empresa_id})
    if not empresa:
        raise HTTPException(status_code=404, detail="Empresa no encontrada")
    current_config = await db.configuration.find_one({"empresa_id": empresa_id})
    if not current_config:
        default_config = Configuration(empresa_id=empresa_id).dict()
        await db.configuration.insert_one(default_config)
    update_data = {k: v for k, v in config_data.dict().items() if v is not None}
    update_data["updated_at"] = datetime.now(timezone.utc)
    if update_data:
        await db.configuration.update_one({"empresa_id": empresa_id}, {"$set": update_data})
    updated = await db.configuration.find_one({"empresa_id": empresa_id})
    updated.pop("_id", None)
    return updated

@owner_router.get("/config")
async def owner_get_config(_=Depends(verify_owner_token)):
    smtp = await get_smtp_config()
    return {
        "suscripcion_precio": await get_precio_suscripcion(),
        "suscripcion_plan_nombre": await get_plan_nombre_suscripcion(),
        "precio_emprendedor": await get_precio_emprendedor(),
        "precio_profesional": await get_precio_profesional(),
        "precio_empresarial": await get_precio_empresarial(),
        "whatsapp_numero": await get_whatsapp_numero(),
        "trial_dias": await get_trial_dias(),
        "grace_days": await get_grace_days(),
        "dias_alerta": await get_dias_alerta(),
        "descuento_anual_pct": await get_descuento_anual_pct(),
        "saas_nombre": await get_saas_nombre(),
        "statement_descriptor": await get_statement_descriptor(),
        "smtp_host": smtp.get("host", SMTP_HOST),
        "smtp_port": smtp.get("port", SMTP_PORT),
        "smtp_user": smtp.get("user", SMTP_USER),
        "smtp_password": smtp.get("password", SMTP_PASSWORD),
        "smtp_from": smtp.get("from_address", EMAIL_FROM),
    }

class OwnerConfigUpdate(BaseModel):
    suscripcion_precio: Optional[float] = None
    suscripcion_plan_nombre: Optional[str] = None
    precio_emprendedor: Optional[float] = None
    precio_profesional: Optional[float] = None
    precio_empresarial: Optional[float] = None
    precio_tienda: Optional[float] = None
    precio_sucursal_extra: Optional[float] = None
    precio_pack_usuarios: Optional[float] = None
    whatsapp_numero: Optional[str] = None
    trial_dias: Optional[int] = None
    grace_days: Optional[int] = None
    dias_alerta: Optional[list] = None
    descuento_anual_pct: Optional[int] = None
    saas_nombre: Optional[str] = None
    statement_descriptor: Optional[str] = None
    smtp_host: Optional[str] = None
    smtp_port: Optional[int] = None
    smtp_user: Optional[str] = None
    smtp_password: Optional[str] = None
    smtp_from: Optional[str] = None

@owner_router.put("/config")
async def owner_update_config(data: OwnerConfigUpdate, _=Depends(verify_owner_token)):
    simple_keys = [
        ("suscripcion_precio", data.suscripcion_precio),
        ("suscripcion_plan_nombre", data.suscripcion_plan_nombre),
        ("precio_emprendedor", data.precio_emprendedor),
        ("precio_profesional", data.precio_profesional),
        ("precio_empresarial", data.precio_empresarial),
        ("precio_tienda", data.precio_tienda),
        ("precio_sucursal_extra", data.precio_sucursal_extra),
        ("precio_pack_usuarios", data.precio_pack_usuarios),
        ("whatsapp_numero", data.whatsapp_numero),
        ("trial_dias", data.trial_dias),
        ("grace_days", data.grace_days),
        ("dias_alerta", data.dias_alerta),
        ("descuento_anual_pct", data.descuento_anual_pct),
        ("saas_nombre", data.saas_nombre),
        ("statement_descriptor", data.statement_descriptor),
    ]
    for key, value in simple_keys:
        if value is not None:
            await db.system_config.update_one(
                {"key": key},
                {"$set": {"value": value}},
                upsert=True,
            )
    smtp_fields = {
        k: v for k, v in {
            "host": data.smtp_host,
            "port": data.smtp_port,
            "user": data.smtp_user,
            "password": data.smtp_password,
            "from_address": data.smtp_from,
        }.items() if v is not None
    }
    if smtp_fields:
        existing = await get_smtp_config()
        merged = {**existing, **smtp_fields}
        await db.system_config.update_one(
            {"key": "smtp_config"},
            {"$set": {"value": merged}},
            upsert=True,
        )
    return {"ok": True}

@owner_router.get("/alertas")
async def owner_get_alertas(_=Depends(verify_owner_token)):
    """Empresas con suscripciones próximas a vencer (≤ 10 días) y últimas alertas generadas."""
    now = datetime.now(timezone.utc)
    suscripciones = await db.suscripciones.find(
        {"status": {"$in": [SuscripcionStatus.TRIAL, SuscripcionStatus.ACTIVA]}}
    ).to_list(None)
    por_vencer = []
    for sus in suscripciones:
        vencimiento = sus.get("fecha_vencimiento")
        if isinstance(vencimiento, str):
            vencimiento = datetime.fromisoformat(vencimiento)
        if vencimiento and not vencimiento.tzinfo:
            vencimiento = vencimiento.replace(tzinfo=timezone.utc)
        if not vencimiento:
            continue
        dias_restantes = (vencimiento - now).days
        if dias_restantes <= 10:
            empresa = await db.empresas.find_one({"id": sus["empresa_id"]})
            por_vencer.append({
                "empresa_id": sus["empresa_id"],
                "empresa_nombre": empresa["nombre"] if empresa else sus["empresa_id"],
                "status": sus.get("status"),
                "plan_nombre": sus.get("plan_nombre"),
                "fecha_vencimiento": sus.get("fecha_vencimiento"),
                "dias_restantes": max(0, dias_restantes),
            })
    por_vencer.sort(key=lambda x: x["dias_restantes"])
    alertas_recientes = await db.notificaciones.find().sort("fecha", -1).limit(50).to_list(50)
    return {
        "por_vencer": por_vencer,
        "alertas_recientes": [Notificacion(**a).dict() for a in alertas_recientes],
    }

@owner_router.post("/alertas/generar")
async def owner_generar_alertas(_=Depends(verify_owner_token)):
    """Genera manualmente alertas para suscripciones próximas a vencer."""
    generadas = await generar_alertas_vencimiento()
    return {"ok": True, "generadas": generadas}

@owner_router.get("/pagos")
async def owner_get_pagos(_=Depends(verify_owner_token)):
    """Todos los pagos de suscripción ordenados por fecha descendente."""
    pagos = await db.pagos_suscripcion.find({}).sort("fecha", -1).to_list(1000)
    empresas_cache: dict = {}
    result = []
    for p in pagos:
        eid = p.get("empresa_id", "")
        if eid not in empresas_cache:
            emp = await db.empresas.find_one({"id": eid})
            empresas_cache[eid] = emp["nombre"] if emp else eid
        pago_dict = {k: v for k, v in p.items() if k != "_id"}
        pago_dict["empresa_nombre"] = empresas_cache[eid]
        result.append(pago_dict)
    return result

# ─── Router AFIP/ARCA ─────────────────────────────────────────────────────────

afip_router = APIRouter(prefix="/api/afip")
_afip_service = AfipService()

@afip_router.get("/config")
async def get_afip_config(user: User = Depends(require_role([UserRole.ADMIN]))):
    """Retorna la configuración AFIP de la empresa (sin exponer la clave privada)."""
    cfg = await db.afip_config.find_one({"empresa_id": user.empresa_id, "activo": True})
    if not cfg:
        return {"configurado": False}
    return {
        "configurado": True,
        "cuit": cfg.get("cuit"),
        "punto_venta": cfg.get("punto_venta"),
        "ambiente": cfg.get("ambiente"),
        "tipo_comprobante_default": cfg.get("tipo_comprobante_default"),
        "razon_social": cfg.get("razon_social"),
        "tiene_certificado": bool(cfg.get("cert_pem")),
        "tiene_clave": bool(cfg.get("key_pem_encrypted")),
    }

@afip_router.post("/config")
async def save_afip_config(data: AfipConfigCreate, user: User = Depends(require_role([UserRole.ADMIN]))):
    """Crea o actualiza la configuración AFIP (sin tocar cert/key)."""
    now = datetime.now(timezone.utc)
    existing = await db.afip_config.find_one({"empresa_id": user.empresa_id})
    if existing:
        await db.afip_config.update_one(
            {"empresa_id": user.empresa_id},
            {"$set": {
                "cuit": data.cuit,
                "punto_venta": data.punto_venta,
                "ambiente": data.ambiente,
                "tipo_comprobante_default": data.tipo_comprobante_default,
                "razon_social": data.razon_social or "",
                "domicilio_fiscal": data.domicilio_fiscal,
                "condicion_iva_emisor": data.condicion_iva_emisor or "RI",
                "inicio_actividades": data.inicio_actividades,
                "iibb": data.iibb,
                "concepto_default": data.concepto_default or 1,
                "activo": True,
                "updated_at": now,
            }}
        )
    else:
        cfg = AfipConfig(**data.dict(), empresa_id=user.empresa_id)
        await db.afip_config.insert_one(cfg.dict())
    return {"ok": True, "mensaje": "Configuración AFIP guardada"}

@afip_router.post("/config/upload-cert")
async def upload_afip_cert(
    cert_file: Optional[UploadFile] = File(None),
    key_file: Optional[UploadFile] = File(None),
    p12_file: Optional[UploadFile] = File(None),
    p12_password: Optional[str] = None,
    user: User = Depends(require_role([UserRole.ADMIN]))
):
    """
    Sube el certificado y/o clave privada de AFIP.
    Acepta:
      - p12_file: archivo .p12 (extrae cert + key automáticamente)
      - cert_file + key_file: archivos .pem separados
    """
    cfg = await db.afip_config.find_one({"empresa_id": user.empresa_id})
    if not cfg:
        raise HTTPException(status_code=400, detail="Primero configure los datos básicos de AFIP (CUIT, punto de venta).")

    update = {"updated_at": datetime.now(timezone.utc)}

    if p12_file:
        p12_bytes = await p12_file.read()
        pwd = p12_password.encode() if p12_password else None
        try:
            cert_pem, key_pem = extract_p12(p12_bytes, pwd)
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"Error al leer el archivo .p12: {e}")
        update["cert_pem"] = base64.b64encode(cert_pem).decode()
        update["key_pem_encrypted"] = encrypt_private_key(key_pem, SECRET_KEY)

    if cert_file:
        cert_bytes = await cert_file.read()
        update["cert_pem"] = base64.b64encode(cert_bytes).decode()

    if key_file:
        key_bytes = await key_file.read()
        update["key_pem_encrypted"] = encrypt_private_key(key_bytes, SECRET_KEY)

    await db.afip_config.update_one({"empresa_id": user.empresa_id}, {"$set": update})
    return {"ok": True, "mensaje": "Certificado cargado correctamente"}

@afip_router.post("/test")
async def test_afip_conexion(user: User = Depends(require_role([UserRole.ADMIN]))):
    """Llama FEDummy para verificar conectividad con los servidores de ARCA."""
    cfg = await db.afip_config.find_one({"empresa_id": user.empresa_id, "activo": True})
    if not cfg:
        raise HTTPException(status_code=400, detail="AFIP no está configurado para esta empresa.")
    result = await _afip_service.test_conexion(cfg, SECRET_KEY, db)
    if not result["ok"]:
        raise HTTPException(status_code=503, detail=f"Error de conexión con ARCA: {result.get('error')}")
    return result

@afip_router.post("/reintentar/{sale_id}")
async def reintentar_cae(sale_id: str, user: User = Depends(require_role([UserRole.ADMIN]))):
    """Reintenta obtener el CAE para una venta en estado contingencia o error."""
    sale_doc = await db.sales.find_one({"id": sale_id, "empresa_id": user.empresa_id})
    if not sale_doc:
        raise HTTPException(status_code=404, detail="Venta no encontrada.")
    if sale_doc.get("afip_estado") == "autorizado":
        return {"ok": True, "mensaje": "La venta ya tiene CAE autorizado.", "cae": sale_doc.get("cae")}

    cfg = await db.afip_config.find_one({"empresa_id": user.empresa_id, "activo": True})
    if not cfg or not cfg.get("cert_pem") or not cfg.get("key_pem_encrypted"):
        raise HTTPException(status_code=400, detail="AFIP no está configurado o falta el certificado.")

    try:
        token, sign = await _afip_service.get_token_sign(cfg, db, SECRET_KEY)
        tipo_cbte = sale_doc.get("tipo_comprobante") or cfg.get("tipo_comprobante_default", 6)
        result = await _afip_service.solicitar_cae(
            sale_doc, cfg, token, sign, tipo_cbte,
            cuit_receptor=sale_doc.get("cuit_receptor")
        )
        await db.sales.update_one(
            {"id": sale_id},
            {"$set": {
                "cae": result["cae"],
                "cae_vencimiento": result["cae_vencimiento"],
                "afip_estado": "autorizado",
                "afip_error": None,
                "nro_comprobante_afip": result["nro_comprobante"],
            }}
        )
        return {"ok": True, "cae": result["cae"], "cae_vencimiento": result["cae_vencimiento"]}
    except Exception as e:
        await db.sales.update_one(
            {"id": sale_id},
            {"$set": {"afip_estado": "error", "afip_error": str(e)}}
        )
        raise HTTPException(status_code=503, detail=f"Error al obtener CAE: {e}")

@afip_router.get("/ventas-pendientes")
async def get_ventas_pendientes(user: User = Depends(require_role([UserRole.ADMIN]))):
    """Lista ventas con CAE pendiente (contingencia o error)."""
    ventas = await db.sales.find({
        "empresa_id": user.empresa_id,
        "afip_estado": {"$in": ["contingencia", "error"]}
    }).to_list(200)
    return [Sale(**v) for v in ventas]

@afip_router.post("/reintentar-nc/{credit_note_id}")
async def reintentar_cae_nc(
    credit_note_id: str,
    body: RetryNcRequest = Body(default=RetryNcRequest()),
    user: User = Depends(require_role([UserRole.ADMIN]))
):
    """Reintenta obtener el CAE para una nota de crédito en contingencia."""
    nc_doc = await db.credit_notes.find_one({"id": credit_note_id, "empresa_id": user.empresa_id})
    if not nc_doc:
        raise HTTPException(status_code=404, detail="Nota de crédito no encontrada.")
    if nc_doc.get("afip_estado") == "autorizado":
        return {"ok": True, "mensaje": "La nota de crédito ya tiene CAE.", "cae": nc_doc.get("cae")}

    # Recuperar la venta original para obtener tipo_comprobante y nro_comprobante_afip
    sale_doc = await db.sales.find_one({"id": nc_doc["sale_id"], "empresa_id": user.empresa_id})
    if not sale_doc:
        raise HTTPException(status_code=404, detail="Venta original no encontrada.")
    if sale_doc.get("afip_estado") != "autorizado":
        raise HTTPException(status_code=400, detail="La venta original no tiene CAE autorizado.")

    NC_TIPO_MAP = {1: 3, 6: 8, 11: 13}
    nc_tipo = NC_TIPO_MAP.get(sale_doc.get("tipo_comprobante"))
    if not nc_tipo:
        raise HTTPException(status_code=400, detail="La venta original no es una factura electrónica.")

    cfg = await db.afip_config.find_one({"empresa_id": user.empresa_id, "activo": True})
    if not cfg or not cfg.get("cert_pem") or not cfg.get("key_pem_encrypted"):
        raise HTTPException(status_code=400, detail="AFIP no está configurado o falta el certificado.")

    try:
        token_a, sign_a = await _afip_service.get_token_sign(cfg, db, SECRET_KEY)
        total_return = nc_doc["total"]
        tax_rate = cfg.get("tax_rate", 0.21) if nc_tipo != 13 else 0.0
        if tax_rate > 0:
            nc_subtotal = round(total_return / (1 + tax_rate), 2)
            nc_impuestos = round(total_return - nc_subtotal, 2)
        else:
            nc_subtotal = round(total_return, 2)
            nc_impuestos = 0.0
        nc_sale_dict = {
            "total": round(total_return, 2),
            "subtotal": nc_subtotal,
            "impuestos": nc_impuestos,
            "impuestos_extra_total": 0.0,
        }
        cbtes_asoc = [{
            "Tipo": sale_doc["tipo_comprobante"],
            "PtoVta": cfg["punto_venta"],
            "Nro": sale_doc["nro_comprobante_afip"],
        }]
        effective_cuit = body.cuit_receptor or sale_doc.get("cuit_receptor")
        result = await _afip_service.solicitar_cae(
            nc_sale_dict, cfg, token_a, sign_a, nc_tipo,
            cuit_receptor=effective_cuit,
            cbtes_asoc=cbtes_asoc,
        )
        await db.credit_notes.update_one(
            {"id": credit_note_id},
            {"$set": {
                "cae": result["cae"],
                "cae_vencimiento": result["cae_vencimiento"],
                "afip_estado": "autorizado",
                "tipo_comprobante_nc": nc_tipo,
                "nro_comprobante_afip": result["nro_comprobante"],
                "afip_error": None,
            }}
        )
        return {"ok": True, "cae": result["cae"], "cae_vencimiento": result["cae_vencimiento"]}
    except Exception as e:
        await db.credit_notes.update_one(
            {"id": credit_note_id},
            {"$set": {
                "afip_estado": "contingencia",
                "afip_error": str(e),
                "tipo_comprobante_nc": nc_tipo,
            }}
        )
        raise HTTPException(status_code=503, detail=f"Error al obtener CAE para NC: {e}")


# ─────────────────────────────────────────────
# INTEGRACIÓN PEDIDOSYA (Partner API de catálogo) — configuración y credenciales por tenant
# ─────────────────────────────────────────────

class PedidosYaVendorMap(BaseModel):
    branch_id: str
    vendor_id: str

class PedidosYaConfig(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    empresa_id: str
    chain_id: Optional[str] = None
    environment: str = "production"              # "production" | "sandbox"
    client_id: Optional[str] = None
    client_secret_encrypted: Optional[str] = None    # cifrado con Fernet (igual que AFIP)
    webhook_secret_encrypted: Optional[str] = None
    vendors: List[PedidosYaVendorMap] = Field(default_factory=list)  # mapeo sucursal -> vendor_id
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class PedidosYaConfigUpdate(BaseModel):
    chain_id: Optional[str] = None
    environment: Optional[str] = None
    client_id: Optional[str] = None
    client_secret: Optional[str] = None       # si se omite/vacío, se conserva el actual
    webhook_secret: Optional[str] = None      # idem
    vendors: Optional[List[PedidosYaVendorMap]] = None

class PedidosYaToggleRequest(BaseModel):
    branch_id: str
    product_id: str
    activo: bool

class PedidosYaPrecioRequest(BaseModel):
    branch_id: str
    product_id: str
    precio: float

class PedidosYaPrecioAltaRequest(BaseModel):
    branch_id: str
    product_id: str
    precio: float

class PedidosYaAltaRequest(BaseModel):
    branch_id: str
    product_id: str

class PedidosYaBulkAltaRequest(BaseModel):
    branch_id: str
    aplicar_a_todos: bool = False
    product_ids: Optional[List[str]] = None  # usado cuando aplicar_a_todos=False
    search: Optional[str] = None             # usado cuando aplicar_a_todos=True, mismos filtros que /productos
    category_id: Optional[str] = None
    kind: Optional[str] = None

class PedidosYaBulkPrecioRequest(BaseModel):
    branch_id: str
    tipo: str  # "incrementar" | "decrementar"
    valor: float  # porcentaje a aplicar sobre el precio actual en PedidosYa
    aplicar_a_todos: bool = False
    product_ids: Optional[List[str]] = None  # usado cuando aplicar_a_todos=False
    search: Optional[str] = None             # usado cuando aplicar_a_todos=True, mismos filtros que /productos
    category_id: Optional[str] = None
    kind: Optional[str] = None
    estado: Optional[str] = None

class PedidosYaPrecioSugeridoItem(BaseModel):
    product_id: str
    precio_nuevo: float  # nuevo precio de venta en la sucursal (ya aplicado), base para el margen guardado

class PedidosYaPrecioSugeridoRequest(BaseModel):
    branch_id: str
    items: List[PedidosYaPrecioSugeridoItem]

class PedidosYaPrecioAbsolutoItem(BaseModel):
    product_id: str
    precio: float  # precio final a publicar en PedidosYa (no un %, el valor ya calculado)

class PedidosYaPrecioAbsolutoBulkRequest(BaseModel):
    branch_id: str
    items: List[PedidosYaPrecioAbsolutoItem]

class PedidosYaBulkToggleRequest(BaseModel):
    branch_id: str
    activo: bool
    aplicar_a_todos: bool = False
    product_ids: Optional[List[str]] = None
    search: Optional[str] = None
    category_id: Optional[str] = None
    kind: Optional[str] = None
    estado: Optional[str] = None

PEDIDOSYA_HOSTS = {
    "production": "https://pedidosya.partner.deliveryhero.io",
    "sandbox": "https://sandbox.partner.deliveryhero.io",
}

# Cache de access_token en memoria por empresa (vive 2hs del lado de PedidosYa, igual que
# un restart del proceso lo invalida igual, no hace falta persistirlo).
_pedidosya_token_cache: dict = {}
_pedidosya_catalog_cache: dict = {}  # f"{chain_id}|{vendor_id}|{environment}" -> (timestamp, (existentes, activos, precios))
_pedidosya_catalog_locks: dict = {}  # misma clave -> asyncio.Lock, para no pedir el catálogo remoto en paralelo
_PEDIDOSYA_CATALOG_CACHE_TTL = 20  # segundos

def _pedidosya_base_url(environment: str) -> str:
    return PEDIDOSYA_HOSTS.get(environment, PEDIDOSYA_HOSTS["production"])

async def _get_pedidosya_config_or_400(empresa_id: str) -> dict:
    cfg = await db.pedidosya_config.find_one({"empresa_id": empresa_id})
    if not cfg or not cfg.get("chain_id") or not cfg.get("client_id") or not cfg.get("client_secret_encrypted"):
        raise HTTPException(status_code=400, detail="PedidosYa no está configurado. Completá la configuración primero.")
    return cfg

async def _get_pedidosya_token(empresa_id: str, cfg: dict) -> str:
    cached = _pedidosya_token_cache.get(empresa_id)
    now = datetime.now(timezone.utc)
    if cached and cached[1] > now:
        return cached[0]

    client_secret = decrypt_private_key(cfg["client_secret_encrypted"], SECRET_KEY).decode()
    base_url = _pedidosya_base_url(cfg.get("environment", "production"))
    try:
        async with httpx.AsyncClient() as client_http:
            resp = await client_http.post(
                f"{base_url}/v2/oauth/token",
                data={
                    "grant_type": "client_credentials",
                    "client_id": cfg["client_id"],
                    "client_secret": client_secret,
                },
                timeout=15,
            )
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Error al conectar con PedidosYa: {e}")

    if resp.status_code != 200:
        raise HTTPException(status_code=502, detail=f"PedidosYa rechazó las credenciales ({resp.status_code}): {resp.text[:300]}")

    token_data = resp.json()
    token = token_data["access_token"]
    expires_in = token_data.get("expires_in", 7200)
    _pedidosya_token_cache[empresa_id] = (token, now + timedelta(seconds=max(0, expires_in - 60)))
    return token

def _pedidosya_vendor_id(cfg: dict, branch_id: str) -> str:
    for v in cfg.get("vendors", []):
        if v.get("branch_id") == branch_id:
            return v.get("vendor_id")
    raise HTTPException(status_code=400, detail="Esta sucursal no tiene un Vendor ID de PedidosYa configurado.")

def _pedidosya_sku(codigo_barras: Optional[str]) -> Optional[str]:
    """PedidosYa identifica los productos de su catálogo por SKU en formato GTIN-14: si nuestro
    código de barras es numérico y más corto (EAN-8/EAN-13/UPC-A), lo completamos con ceros a la
    izquierda para que matchee con lo que ellos tienen cargado."""
    if not codigo_barras:
        return codigo_barras
    codigo = codigo_barras.strip()
    if codigo.isdigit() and len(codigo) < 14:
        return codigo.zfill(14)
    return codigo

def _calc_margen_pedidosya(precio_sucursal: Optional[float], precio_pedidosya: Optional[float]) -> Optional[int]:
    """% de margen entre el precio de venta en la sucursal y el precio en PedidosYa (mismo criterio que
    el margen costo/venta: (destino - base) / base * 100), redondeado a 0 decimales."""
    if precio_sucursal is None or precio_pedidosya is None:
        return None
    try:
        # El precio que devuelve el catálogo remoto de PedidosYa a veces viene como string.
        precio_sucursal = float(precio_sucursal)
        precio_pedidosya = float(precio_pedidosya)
    except (TypeError, ValueError):
        return None
    if not precio_sucursal:
        return None
    return round((precio_pedidosya - precio_sucursal) / precio_sucursal * 100)

async def _pedidosya_fetch_catalog_skus(cfg: dict, token: str, vendor_id: str) -> tuple:
    """Versión cacheada (TTL corto) de _pedidosya_fetch_catalog_skus_raw.

    El catálogo remoto de un vendor puede tener miles de productos paginados de 200 en 200, y varias
    operaciones (listar productos, dar de alta, cambiar precios, el prefetch de la página siguiente)
    llaman a esto para el mismo vendor en cuestión de segundos. Sin cache, cada una repetía todas las
    páginas remotas desde cero. PedidosYa procesa los cambios de forma asíncrona (con su propio delay),
    así que un TTL de unos segundos no empeora la consistencia real."""
    key = f"{cfg['chain_id']}|{vendor_id}|{cfg.get('environment', 'production')}"
    now = time.monotonic()
    cached = _pedidosya_catalog_cache.get(key)
    if cached and now - cached[0] < _PEDIDOSYA_CATALOG_CACHE_TTL:
        return cached[1]

    lock = _pedidosya_catalog_locks.setdefault(key, asyncio.Lock())
    async with lock:
        # Puede haberse completado mientras esperábamos el lock.
        cached = _pedidosya_catalog_cache.get(key)
        now = time.monotonic()
        if cached and now - cached[0] < _PEDIDOSYA_CATALOG_CACHE_TTL:
            return cached[1]
        data = await _pedidosya_fetch_catalog_skus_raw(cfg, token, vendor_id)
        _pedidosya_catalog_cache[key] = (time.monotonic(), data)
        return data

def _pedidosya_nombre_producto(product: dict) -> Optional[str]:
    """Nombre legible de un producto del catálogo remoto de PedidosYa. El campo "title" viene vacío en
    la práctica (al menos en producción) — el nombre real está en "translations", un objeto por idioma/
    país (ej. {"es_AR": "...", "es_BO": "...", ...}). Preferimos es_AR (todas las empresas que usan esta
    integración son de Argentina) y si no está, cualquier otra traducción disponible."""
    titulo = (product.get("title") or "").strip()
    if titulo:
        return titulo
    traducciones = product.get("translations") or {}
    if traducciones.get("es_AR"):
        return traducciones["es_AR"]
    for valor in traducciones.values():
        if valor:
            return valor
    return None

def _pedidosya_primer_imagen(product: dict) -> Optional[str]:
    """Saca la URL de la primera imagen de un producto del catálogo de PedidosYa (campo "images"),
    tolerando que cada elemento sea directamente una URL o un objeto con la URL adentro."""
    for img in product.get("images") or []:
        if isinstance(img, str) and img:
            return img
        if isinstance(img, dict):
            url = img.get("url") or img.get("src") or img.get("image_url")
            if url:
                return url
    return None

async def _pedidosya_fetch_catalog_skus_raw(cfg: dict, token: str, vendor_id: str) -> tuple:
    """Trae del catálogo remoto de PedidosYa los SKUs/códigos de barra de ese vendor.

    Devuelve (existentes, activos, precios, imagenes, nombres, productos). "existentes" son TODOS los
    SKUs que PedidosYa ya conoce para este vendor (estén activos o no) — la API de catálogo solo permite
    ACTUALIZAR productos que PedidosYa ya tiene cargados, nunca crearlos, así que esto es lo que
    determina si se puede publicar un producto desde acá. "activos" es el subconjunto que hoy está
    activo en la tienda. "productos" es la lista cruda (uno por producto remoto, sin aplanar por sku/
    barcode) — la usa el matcheo por nombre de /pedidosya/sin-coincidencia, que necesita saber qué
    SKUs pertenecen a un mismo producto remoto en vez de solo el set aplanado."""
    base_url = _pedidosya_base_url(cfg.get("environment", "production"))
    existentes = set()
    activos = set()
    precios = {}
    imagenes = {}
    nombres = {}
    productos = []

    def _merge(catalog_data: dict) -> None:
        for p in catalog_data.get("products", []):
            skus = [s for s in [p.get("sku")] + list(p.get("barcodes") or []) if s]
            existentes.update(skus)
            if p.get("active"):
                activos.update(skus)
            precio = p.get("price")
            if precio is not None:
                for s in skus:
                    precios[s] = precio
            imagen = _pedidosya_primer_imagen(p)
            if imagen:
                for s in skus:
                    imagenes[s] = imagen
            titulo = _pedidosya_nombre_producto(p)
            if titulo:
                for s in skus:
                    nombres[s] = titulo
            productos.append({
                "sku": p.get("sku"),
                "barcodes": list(p.get("barcodes") or []),
                "title": titulo,
                "price": precio,
                "active": bool(p.get("active")),
                "image": imagen,
            })

    async with httpx.AsyncClient() as client_http:
        async def _fetch_page(page: int) -> dict:
            resp = None
            for intento in range(3):
                resp = await client_http.get(
                    f"{base_url}/v2/chains/{cfg['chain_id']}/vendors/{vendor_id}/catalog",
                    params={"page": page, "page_size": 200},
                    headers={"Authorization": f"Bearer {token}"},
                    timeout=20,
                )
                if resp.status_code < 500:
                    break
                # Error transitorio del lado de PedidosYa (ya nos pasó varias veces con page_size alto):
                # reintentamos un par de veces con backoff antes de darnos por vencidos.
                if intento < 2:
                    await asyncio.sleep(1.5 * (intento + 1))
            if resp.status_code != 200:
                raise HTTPException(status_code=502, detail=f"PedidosYa tuvo un error al leer su catálogo ({resp.status_code}). Probá de nuevo en unos segundos — a veces falla transitoriamente del lado de ellos.")
            return resp.json()

        primera = await _fetch_page(1)
        _merge(primera)
        total_pages = primera.get("total_pages", 1)

        if total_pages > 1:
            # Las páginas 2..N no dependen entre sí: pedirlas todas de una (acotado con un semáforo
            # para no bombardear la API de PedidosYa) baja el tiempo total de varias decenas de
            # segundos — una página detrás de la otra — a lo que tarda la más lenta del lote.
            semaforo = asyncio.Semaphore(5)
            async def _fetch_con_limite(page: int) -> dict:
                async with semaforo:
                    return await _fetch_page(page)
            resultados = await asyncio.gather(*[_fetch_con_limite(p) for p in range(2, total_pages + 1)])
            for catalog_data in resultados:
                _merge(catalog_data)

    return existentes, activos, precios, imagenes, nombres, productos


# El GET de /catalog (arriba) devuelve el precio ya descontado por una promo activa en PedidosYa, no el
# precio de lista (confirmado por soporte de PedidosYa, dic/2026). Para precio/margen usamos en cambio el
# endpoint Export Product Catalog, que es asíncrono: se dispara acá, el resultado llega después por
# webhook (pedidosya_webhook, más abajo) y queda cacheado en pedidosya_catalog_prices. El request del
# usuario nunca espera ese webhook: siempre lee el último valor cacheado y dispara un refresco en
# background si está viejo.
_PEDIDOSYA_LIST_PRICE_TTL = timedelta(hours=6)

# asyncio solo guarda una referencia débil a una task "fire-and-forget": sin esto el garbage collector
# puede cancelarla a mitad de camino. Guardamos una referencia fuerte hasta que termina.
_pedidosya_background_tasks: set = set()

def _pedidosya_run_in_background(coro) -> None:
    task = asyncio.create_task(coro)
    _pedidosya_background_tasks.add(task)
    task.add_done_callback(_pedidosya_background_tasks.discard)

async def _pedidosya_request_catalog_export(empresa_id: str, cfg: dict, token: str, vendor_id: str) -> None:
    """Dispara un export de catálogo (fire-and-forget) y registra el job para poder correlacionarlo
    cuando llegue el webhook con el resultado."""
    base_url = _pedidosya_base_url(cfg.get("environment", "production"))
    try:
        async with httpx.AsyncClient() as client_http:
            resp = await client_http.post(
                f"{base_url}/v2/chains/{cfg['chain_id']}/vendors/{vendor_id}/catalog/export",
                headers={"Authorization": f"Bearer {token}"},
                timeout=20,
            )
        if resp.status_code not in (200, 201, 202):
            logger.warning(f"PedidosYa export catalog falló ({resp.status_code}) para vendor {vendor_id}: {resp.text[:300]}")
            return
        job_id = resp.json().get("job_id")
    except Exception as e:
        logger.warning(f"Error pidiendo export de catálogo a PedidosYa (vendor {vendor_id}): {e}")
        return
    if not job_id:
        return
    await db.pedidosya_catalog_exports.insert_one({
        "id": str(uuid.uuid4()),
        "empresa_id": empresa_id,
        "chain_id": cfg["chain_id"],
        "vendor_id": vendor_id,
        "environment": cfg.get("environment", "production"),
        "job_id": job_id,
        "status": "pending",
        "requested_at": datetime.now(timezone.utc),
        "completed_at": None,
    })

def _pedidosya_parse_catalog_export(content: bytes, content_type: str) -> dict:
    """Parsea el archivo que devuelve el download_url del export a {sku: price}.

    Formato exacto todavía no confirmado contra PedidosYa real (a validar en sandbox): probamos primero
    JSON con la misma forma que el GET de /catalog (lista "products" con sku/barcodes/price), y si no,
    CSV con columnas sku/barcode/price."""
    texto = content.decode("utf-8-sig", errors="replace")
    if "json" in (content_type or "") or texto.lstrip().startswith(("{", "[")):
        data = json.loads(texto)
        productos = data.get("products", data) if isinstance(data, dict) else data
        precios = {}
        for p in productos or []:
            precio = p.get("price")
            if precio is None:
                continue
            for s in [s for s in [p.get("sku")] + list(p.get("barcodes") or []) if s]:
                precios[s] = precio
        return precios

    precios = {}
    reader = csv.DictReader(io.StringIO(texto))
    for row in reader:
        precio = row.get("price") or row.get("precio")
        sku = row.get("sku") or row.get("barcode") or row.get("codigo")
        if sku and precio not in (None, ""):
            try:
                precios[sku] = float(precio)
            except ValueError:
                continue
    return precios

async def _pedidosya_process_catalog_export_result(export_job: dict, download_url: str) -> None:
    """Descarga y procesa el resultado de un export ya terminado, y actualiza el cache de precios."""
    try:
        async with httpx.AsyncClient() as client_http:
            resp = await client_http.get(download_url, timeout=60)
        resp.raise_for_status()
        precios = _pedidosya_parse_catalog_export(resp.content, resp.headers.get("content-type", ""))
    except Exception as e:
        logger.warning(f"Error procesando export de catálogo de PedidosYa (job {export_job.get('job_id')}): {e}")
        await db.pedidosya_catalog_exports.update_one({"id": export_job["id"]}, {"$set": {"status": "failed"}})
        return

    now = datetime.now(timezone.utc)
    await db.pedidosya_catalog_prices.update_one(
        {"empresa_id": export_job["empresa_id"], "vendor_id": export_job["vendor_id"]},
        {"$set": {"precios": precios, "updated_at": now}},
        upsert=True,
    )
    await db.pedidosya_catalog_exports.update_one(
        {"id": export_job["id"]},
        {"$set": {"status": "completed", "completed_at": now}},
    )

async def _pedidosya_fetch_list_prices(empresa_id: str, cfg: dict, token: str, vendor_id: str) -> tuple:
    """Precio de lista cacheado (resultado del último export procesado) para este vendor.

    Devuelve (precios, updated_at). Si no hay cache o está vencido dispara un refresco en background
    (no bloquea este request) y devuelve igual lo último que haya, aunque esté viejo o vacío."""
    cached = await db.pedidosya_catalog_prices.find_one({"empresa_id": empresa_id, "vendor_id": vendor_id})
    updated_at = cached.get("updated_at") if cached else None
    vencido = updated_at is None or (datetime.now(timezone.utc) - updated_at.replace(tzinfo=timezone.utc)) > _PEDIDOSYA_LIST_PRICE_TTL

    pending = await db.pedidosya_catalog_exports.find_one({
        "empresa_id": empresa_id, "vendor_id": vendor_id, "status": "pending",
    })
    if vencido and not pending:
        _pedidosya_run_in_background(_pedidosya_request_catalog_export(empresa_id, cfg, token, vendor_id))

    return (cached.get("precios", {}) if cached else {}), updated_at

async def _pedidosya_list_prices_updated_at(empresa_id: str, vendor_id: str) -> Optional[datetime]:
    cached = await db.pedidosya_catalog_prices.find_one({"empresa_id": empresa_id, "vendor_id": vendor_id})
    return cached.get("updated_at") if cached else None


pedidosya_router = APIRouter(prefix="/api/pedidosya")

@pedidosya_router.get("/config")
async def get_pedidosya_config(user: User = Depends(require_modulo("pedidosya"))):
    """Configuración de PedidosYa de la empresa (sin exponer secretos)."""
    cfg = await db.pedidosya_config.find_one({"empresa_id": user.empresa_id})
    branches = await db.branches.find({"empresa_id": user.empresa_id, "activo": True}).sort("created_at", 1).to_list(100)
    sucursales = [{"id": b["id"], "nombre": b["nombre"]} for b in branches]
    if not cfg:
        return {
            "configurado": False,
            "empresa_id": user.empresa_id,
            "chain_id": None,
            "environment": "production",
            "client_id": None,
            "tiene_client_secret": False,
            "tiene_webhook_secret": False,
            "vendors": [],
            "sucursales": sucursales,
        }
    return {
        "configurado": bool(cfg.get("chain_id") and cfg.get("client_id") and cfg.get("client_secret_encrypted")),
        "empresa_id": user.empresa_id,
        "chain_id": cfg.get("chain_id"),
        "environment": cfg.get("environment", "production"),
        "client_id": cfg.get("client_id"),
        "tiene_client_secret": bool(cfg.get("client_secret_encrypted")),
        "tiene_webhook_secret": bool(cfg.get("webhook_secret_encrypted")),
        "vendors": cfg.get("vendors", []),
        "sucursales": sucursales,
    }

@pedidosya_router.put("/config")
async def save_pedidosya_config(data: PedidosYaConfigUpdate, user: User = Depends(require_modulo("pedidosya"))):
    existing = await db.pedidosya_config.find_one({"empresa_id": user.empresa_id})
    update = {"updated_at": datetime.now(timezone.utc)}

    if data.chain_id is not None:
        update["chain_id"] = data.chain_id.strip()
    if data.environment is not None:
        if data.environment not in ("production", "sandbox"):
            raise HTTPException(status_code=400, detail="environment debe ser 'production' o 'sandbox'")
        update["environment"] = data.environment
    if data.client_id is not None:
        update["client_id"] = data.client_id.strip()
    if data.client_secret:
        update["client_secret_encrypted"] = encrypt_private_key(data.client_secret.encode(), SECRET_KEY)
    if data.webhook_secret:
        update["webhook_secret_encrypted"] = encrypt_private_key(data.webhook_secret.encode(), SECRET_KEY)
    if data.vendors is not None:
        branch_ids = {b["id"] for b in await db.branches.find({"empresa_id": user.empresa_id}, {"id": 1}).to_list(1000)}
        for v in data.vendors:
            if v.branch_id not in branch_ids:
                raise HTTPException(status_code=400, detail="Sucursal inválida en el mapeo de vendors")
        update["vendors"] = [v.dict() for v in data.vendors]

    if existing:
        await db.pedidosya_config.update_one({"empresa_id": user.empresa_id}, {"$set": update})
    else:
        cfg = PedidosYaConfig(empresa_id=user.empresa_id, **{k: v for k, v in update.items() if k != "updated_at"})
        await db.pedidosya_config.insert_one(cfg.dict())

    _pedidosya_token_cache.pop(user.empresa_id, None)
    return {"ok": True, "mensaje": "Configuración de PedidosYa guardada"}

@pedidosya_router.post("/test")
async def test_pedidosya_conexion(user: User = Depends(require_modulo("pedidosya"))):
    """Verifica que las credenciales configuradas permitan obtener un access_token."""
    cfg = await _get_pedidosya_config_or_400(user.empresa_id)
    await _get_pedidosya_token(user.empresa_id, cfg)
    return {"ok": True, "mensaje": "Conexión exitosa, token obtenido correctamente.", "environment": cfg.get("environment", "production")}

def _pedidosya_build_products_query(empresa_id: str, search: Optional[str], category_id: Optional[str], kind: Optional[str], product_ids: Optional[List[str]] = None) -> dict:
    query = {"empresa_id": empresa_id, "activo": True}
    if search:
        query["$or"] = _product_search_or(search)
    if category_id:
        query["categoria_id"] = category_id
    if kind:
        query["kind"] = kind
    if product_ids is not None:
        query["id"] = {"$in": product_ids}
    return query

async def _pedidosya_build_catalog_items(empresa_id: str, branch_id: str, search: Optional[str], category_id: Optional[str], kind: Optional[str], estado: Optional[str], en_catalogo: Optional[str] = None, product_ids: Optional[List[str]] = None, alerta: Optional[str] = None) -> list:
    """Arma la lista de productos de la sucursal cruzada con el catálogo remoto de PedidosYa (existe,
    activo, precio, imagen, margen). La usan tanto el listado paginado como la exportación a Excel/CSV.

    `estado` filtra por si está publicado/activo en PedidosYa ("publicado"/"no_publicado"). `en_catalogo`
    es un filtro independiente ("si"/"no") por si el producto existe en el catálogo remoto de ese vendor,
    aunque no esté activo — útil para separar "no existe en PedidosYa" de "existe pero está pausado".
    `alerta` filtra por los triángulos de precio/margen desactualizado ("precio", "margen" o
    "cualquiera")."""
    cfg = await _get_pedidosya_config_or_400(empresa_id)
    vendor_id = _pedidosya_vendor_id(cfg, branch_id)
    token = await _get_pedidosya_token(empresa_id, cfg)
    skus_existentes, skus_activos, _, imagenes_pedidosya, _, _ = await _pedidosya_fetch_catalog_skus(cfg, token, vendor_id)
    precios_pedidosya, _precios_updated_at = await _pedidosya_fetch_list_prices(empresa_id, cfg, token, vendor_id)

    query = _pedidosya_build_products_query(empresa_id, search, category_id, kind, product_ids)
    products = await db.products.find(query).to_list(None)
    product_ids = [p.get("id") for p in products]
    bps = await db.branch_products.find({
        "product_id": {"$in": product_ids},
        "branch_id": branch_id,
        "empresa_id": empresa_id,
    }).to_list(None)
    bp_map = {bp["product_id"]: bp for bp in bps}

    all_items = []
    margen_updates = []
    imagen_updates = []
    activo_pedidosya_updates = []
    for p in products:
        bp = bp_map.get(p.get("id"))
        codigo = p.get("codigo_barras")
        sku = _pedidosya_sku(codigo)
        existe_en_pedidosya = bool(sku) and sku in skus_existentes
        activo_pedidosya = bool(sku) and sku in skus_activos
        imagen_pedidosya = imagenes_pedidosya.get(sku) if sku else None
        # Guardamos la foto en el producto para poder mostrarla también en las grillas de Productos
        # y de Sucursal, no solo acá: solo se escribe cuando cambió, para no pegarle a Mongo en cada
        # fetch del catálogo (esto se llama seguido: paginado, prefetch, altas, cambios de precio...).
        if imagen_pedidosya and imagen_pedidosya != p.get("imagen_pedidosya"):
            imagen_updates.append(UpdateOne({"id": p["id"]}, {"$set": {"imagen_pedidosya": imagen_pedidosya}}))
        # Igual con "publicado en PedidosYa", pero en branch_products (es por sucursal): así el POS
        # puede mostrar la insignia sin tener que consultar la API remota en cada carga del punto de venta.
        if bp and bp.get("activo_pedidosya") != activo_pedidosya:
            activo_pedidosya_updates.append(UpdateOne({"id": bp["id"]}, {"$set": {"activo_pedidosya": activo_pedidosya}}))
        if estado == "publicado" and not activo_pedidosya:
            continue
        if estado == "no_publicado" and activo_pedidosya:
            continue
        if en_catalogo == "si" and not existe_en_pedidosya:
            continue
        if en_catalogo == "no" and existe_en_pedidosya:
            continue
        precio_sucursal = bp.get("precio") if bp else p.get("precio")
        precio_pedidosya = precios_pedidosya.get(sku) if sku else None
        precio_pedidosya_alta = bp.get("precio_pedidosya_alta") if bp else None
        precio_pedidosya_configurado = bp.get("precio_pedidosya_configurado") if bp else None
        precio_pedidosya_discrepancia = False
        if existe_en_pedidosya and precio_pedidosya_configurado is not None and precio_pedidosya is not None:
            try:
                precio_pedidosya_discrepancia = abs(float(precio_pedidosya) - float(precio_pedidosya_configurado)) >= 0.01
            except (TypeError, ValueError):
                precio_pedidosya_discrepancia = False
        # El margen se calcula contra el precio de PedidosYa que esté vigente: el real si el producto
        # ya existe en su catálogo, o el de alta (todavía no publicado) si no.
        precio_pedidosya_efectivo = precio_pedidosya if existe_en_pedidosya else precio_pedidosya_alta
        margen_pedidosya = bp.get("margen_pedidosya") if bp else None
        if margen_pedidosya is None:
            margen_pedidosya = _calc_margen_pedidosya(precio_sucursal, precio_pedidosya_efectivo)
            if margen_pedidosya is not None and bp:
                margen_updates.append(UpdateOne({"id": bp["id"]}, {"$set": {"margen_pedidosya": margen_pedidosya}}))
        # El margen guardado es el que se quiso mantener la última vez que se tocó el precio/margen
        # desde esta pantalla (lo usa /catalogo/precio-sugerido para saber a qué precio llevar
        # PedidosYa tras una recompra). Si el precio de venta en la sucursal cambió por otro lado
        # (compra, ajuste manual) sin que se haya vuelto a sincronizar el precio en PedidosYa, ese
        # guardado queda desactualizado respecto de lo que hoy muestran las otras dos columnas.
        margen_pedidosya_actual = _calc_margen_pedidosya(precio_sucursal, precio_pedidosya_efectivo)
        margen_pedidosya_desactualizado = bool(
            margen_pedidosya is not None
            and margen_pedidosya_actual is not None
            and abs(margen_pedidosya - margen_pedidosya_actual) >= 1
        )
        if alerta == "precio" and not precio_pedidosya_discrepancia:
            continue
        if alerta == "margen" and not margen_pedidosya_desactualizado:
            continue
        if alerta == "cualquiera" and not (precio_pedidosya_discrepancia or margen_pedidosya_desactualizado):
            continue
        all_items.append({
            "product_id": p.get("id"),
            "nombre": p.get("nombre"),
            "codigo_barras": codigo,
            "sku": p.get("sku"),
            "categoria_id": p.get("categoria_id"),
            "tipo": p.get("tipo"),
            "kind": p.get("kind"),
            "precio_sucursal": precio_sucursal,
            "precio_pedidosya": precio_pedidosya,
            "precio_pedidosya_alta": precio_pedidosya_alta,
            "precio_pedidosya_configurado": precio_pedidosya_configurado,
            "precio_pedidosya_discrepancia": precio_pedidosya_discrepancia,
            "margen_pedidosya": margen_pedidosya,
            "margen_pedidosya_actual": margen_pedidosya_actual,
            "margen_pedidosya_desactualizado": margen_pedidosya_desactualizado,
            "activo_sucursal": bp.get("activo", True) if bp else True,
            "puede_sincronizar": existe_en_pedidosya,
            "existe_en_pedidosya": existe_en_pedidosya,
            "activo_pedidosya": activo_pedidosya,
            "imagen_pedidosya": imagen_pedidosya,
        })

    if margen_updates:
        # Backfill: solo se escribe la primera vez que a un producto le faltaba el margen guardado.
        await db.branch_products.bulk_write(margen_updates, ordered=False)
    if imagen_updates:
        await db.products.bulk_write(imagen_updates, ordered=False)
    if activo_pedidosya_updates:
        await db.branch_products.bulk_write(activo_pedidosya_updates, ordered=False)

    return all_items

_PEDIDOSYA_UNIDAD_RE = re.compile(
    r'(\d+(?:[.,]\d+)?)\s*(ML|MLS|CC|CM3|LTS?|LTRS?|LITROS?|L|GRS?|GRAMOS?|G|KGS?|KILOS?|KG|UNIDADES?|UNID|UNI|UN)\b'
)
_PEDIDOSYA_UNIDAD_CANON = {
    'ML': 'ML', 'MLS': 'ML', 'CC': 'ML', 'CM3': 'ML',
    'LT': 'LT', 'LTS': 'LT', 'LTR': 'LT', 'LTRS': 'LT', 'LITRO': 'LT', 'LITROS': 'LT', 'L': 'LT',
    'GR': 'GR', 'GRS': 'GR', 'GRAMO': 'GR', 'GRAMOS': 'GR', 'G': 'GR',
    'KG': 'KG', 'KGS': 'KG', 'KILO': 'KG', 'KILOS': 'KG',
    'UN': 'UN', 'UNI': 'UN', 'UNID': 'UN', 'UNIDAD': 'UN', 'UNIDADES': 'UN',
}

def _pedidosya_normalizar_nombre(texto: Optional[str]) -> str:
    """Normaliza un nombre de producto para comparar por texto: sin acentos, en mayúsculas, sin
    símbolos sueltos. Es la base tanto de la comparación por similitud (rapidfuzz) como de la
    detección de tamaño/gramaje de _pedidosya_extraer_tamanio."""
    if not texto:
        return ""
    texto = unicodedata.normalize('NFKD', texto)
    texto = ''.join(c for c in texto if not unicodedata.combining(c))
    texto = texto.upper()
    texto = re.sub(r'[^A-Z0-9,\.\s]', ' ', texto)
    texto = re.sub(r'\s+', ' ', texto).strip()
    return texto

def _pedidosya_extraer_tamanio(nombre_normalizado: str) -> Optional[tuple]:
    """Busca un patrón cantidad+unidad (ej. "900CC", "1.5LT", "43GR") en el nombre ya normalizado.

    Dos productos pueden tener nombres de texto casi idénticos (misma marca, mismas palabras) pero ser
    presentaciones distintas — "ACEITE COCINERO X900ML" no es "ACEITE COCINERO X1,5LTS". La similitud
    de texto sola los confundiría, así que esto se usa para premiar cuando el tamaño coincide y penalizar
    cuando no. Litros y kilos se pasan a mililitros/gramos para poder comparar "1.5LT" con "1500ML"."""
    match = _PEDIDOSYA_UNIDAD_RE.search(nombre_normalizado)
    if not match:
        return None
    unidad = _PEDIDOSYA_UNIDAD_CANON.get(match.group(2))
    if not unidad:
        return None
    try:
        cantidad = round(float(match.group(1).replace(',', '.')), 3)
    except ValueError:
        return None
    if unidad == 'LT':
        return (cantidad * 1000, 'ML')
    if unidad == 'KG':
        return (cantidad * 1000, 'GR')
    return (cantidad, unidad)

_PEDIDOSYA_STOPWORDS_NOMBRE = {
    'DE', 'DEL', 'LA', 'EL', 'LOS', 'LAS', 'Y', 'CON', 'SIN', 'A', 'AL', 'EN', 'PARA', 'POR',
    'SABOR', 'TIPO', 'UN', 'UNA', 'SU', 'ES',
}

def _pedidosya_tokens_significativos(nombre_normalizado: str) -> set:
    """Palabras "de peso" de un nombre ya normalizado: sin artículos/preposiciones ni palabras de 1-2
    letras, que no aportan nada para decidir si dos nombres son el mismo producto (cualquier nombre
    tiene "DE"/"CON"/"X", eso no dice nada)."""
    tokens = nombre_normalizado.replace(',', ' ').replace('.', ' ').split()
    return {t for t in tokens if len(t) >= 3 and t not in _PEDIDOSYA_STOPWORDS_NOMBRE and not t.isdigit()}

def _pedidosya_mejores_coincidencias(nombre_remoto: Optional[str], candidatos: list, top_n: int = 3) -> list:
    """De los productos candidatos (del sistema, todavía sin coincidencia en PedidosYa), busca los que
    más se parecen por nombre a un producto del catálogo remoto.

    La similitud de texto sola (ej. rapidfuzz.WRatio) no alcanza: dos nombres completamente distintos
    pueden tener una similitud de caracteres alta por pura casualidad de longitud/letras en común (ej.
    "Postre En Polvo Godet..." vs "Aceite De Oliva" da un WRatio engañosamente alto por el partial-ratio
    interno de WRatio, sin que compartan ninguna palabra real). Para evitar sugerir así con falsa
    confianza, primero se exige que compartan al menos una palabra "de peso" (marca o sustantivo — ver
    _pedidosya_tokens_significativos), exacta o con una sola letra de diferencia (abreviatura/typo).
    Recién entre los que pasan ese filtro se puntúa combinando similitud de texto completo con la
    proporción de palabras en común, y se ajusta por tamaño/gramaje (_pedidosya_extraer_tamanio) para no
    confundir presentaciones distintas del mismo producto."""
    nombre_norm = _pedidosya_normalizar_nombre(nombre_remoto)
    if not nombre_norm or not candidatos:
        return []
    tamanio_remoto = _pedidosya_extraer_tamanio(nombre_norm)
    tokens_remoto = _pedidosya_tokens_significativos(nombre_norm)
    if not tokens_remoto:
        return []

    plausibles = []
    for candidato in candidatos:
        tokens_candidato = candidato["_tokens"]
        if tokens_remoto & tokens_candidato:
            plausibles.append(candidato)
        elif any(fuzz.ratio(tr, tc) >= 88 for tr in tokens_remoto for tc in tokens_candidato):
            plausibles.append(candidato)
    if not plausibles:
        return []

    resultados = []
    for candidato in plausibles:
        tokens_candidato = candidato["_tokens"]
        compartidos = tokens_remoto & tokens_candidato
        proporcion_comun = 100 * len(compartidos) / max(1, len(tokens_remoto | tokens_candidato))
        texto = fuzz.WRatio(nombre_norm, candidato["_nombre_norm"])
        # Más peso a la proporción de palabras en común que al texto completo: dos nombres pueden
        # parecerse mucho letra por letra sin ser el mismo producto, pero compartir varias palabras de
        # peso (marca + sustantivo) sí es una señal fuerte de que sí lo son.
        score = 0.4 * texto + 0.6 * proporcion_comun
        tamanio_candidato = candidato["_tamanio"]
        if tamanio_remoto and tamanio_candidato:
            score = min(100, score + 8) if tamanio_remoto == tamanio_candidato else score - 22
        resultados.append({
            "product_id": candidato["id"],
            "nombre": candidato["nombre"],
            "sku": candidato.get("sku"),
            "codigo_barras": candidato.get("codigo_barras"),
            "categoria_id": candidato.get("categoria_id"),
            "precio_sucursal": candidato.get("precio_sucursal"),
            "score": round(max(0, min(100, score))),
        })
    resultados.sort(key=lambda r: r["score"], reverse=True)
    return [r for r in resultados if r["score"] >= 40][:top_n]

@pedidosya_router.get("/sin-coincidencia")
async def get_pedidosya_sin_coincidencia(
    branch_id: str = Query(...),
    page: int = Query(1, ge=1),
    per_page: int = Query(50, ge=1, le=200),
    search: Optional[str] = Query(None),
    user: User = Depends(require_modulo("pedidosya")),
):
    """Productos del catálogo remoto de PedidosYa que no matchean con ningún producto del sistema por
    código de barras — típicamente porque quien los cargó en el portal de PedidosYa los buscó por
    nombre y pudo haber elegido una coincidencia aproximada en vez del producto real (de ahí que de más
    de mil productos remotos, bastantes menos terminen cruzando por código). Para cada uno se sugieren
    los productos del sistema más parecidos por nombre, entre los que tampoco están matcheados/
    publicados todavía (si un candidato ya matcheó con otro producto remoto no tiene sentido
    sugerirlo de nuevo acá)."""
    branch = await db.branches.find_one({"id": branch_id, "empresa_id": user.empresa_id})
    if not branch:
        raise HTTPException(status_code=404, detail="Sucursal no encontrada")

    cfg = await _get_pedidosya_config_or_400(user.empresa_id)
    vendor_id = _pedidosya_vendor_id(cfg, branch_id)
    token = await _get_pedidosya_token(user.empresa_id, cfg)
    skus_existentes, _, _, _, _, productos_remotos = await _pedidosya_fetch_catalog_skus(cfg, token, vendor_id)

    productos_locales = await db.products.find(
        {"empresa_id": user.empresa_id, "activo": True},
        {"id": 1, "nombre": 1, "sku": 1, "codigo_barras": 1, "categoria_id": 1, "precio": 1},
    ).to_list(None)
    bps_candidatos = await db.branch_products.find(
        {"product_id": {"$in": [p.get("id") for p in productos_locales]}, "branch_id": branch_id, "empresa_id": user.empresa_id},
        {"product_id": 1, "precio": 1},
    ).to_list(None)
    precio_sucursal_map = {bp["product_id"]: bp.get("precio") for bp in bps_candidatos}

    local_sku_map = {}
    candidatos = []
    for p in productos_locales:
        sku_local = _pedidosya_sku(p.get("codigo_barras"))
        if sku_local:
            local_sku_map[sku_local] = p
        if not sku_local or sku_local not in skus_existentes:
            nombre_norm = _pedidosya_normalizar_nombre(p.get("nombre"))
            if not nombre_norm:
                continue
            candidatos.append({
                "id": p.get("id"),
                "nombre": p.get("nombre"),
                "sku": p.get("sku"),
                "codigo_barras": p.get("codigo_barras"),
                "categoria_id": p.get("categoria_id"),
                "precio_sucursal": precio_sucursal_map.get(p.get("id"), p.get("precio")),
                "_nombre_norm": nombre_norm,
                "_tamanio": _pedidosya_extraer_tamanio(nombre_norm),
                "_tokens": _pedidosya_tokens_significativos(nombre_norm),
            })

    busqueda = (search or "").strip().lower()
    sin_coincidencia = []
    for rp in productos_remotos:
        claves = [k for k in [rp["sku"]] + rp["barcodes"] if k]
        if any(k in local_sku_map for k in claves):
            continue
        if busqueda:
            texto = f"{rp['title']} {rp['sku'] or ''} {' '.join(rp['barcodes'])}".lower()
            if busqueda not in texto:
                continue
        sin_coincidencia.append(rp)

    items = [{
        "pedidosya_sku": rp["sku"],
        "pedidosya_nombre": rp["title"],
        "pedidosya_precio": rp["price"],
        "pedidosya_activo": rp["active"],
        "pedidosya_imagen": rp["image"],
        "pedidosya_codigos_barras": rp["barcodes"],
        "sugerencias": _pedidosya_mejores_coincidencias(rp["title"], candidatos, top_n=1),
    } for rp in sin_coincidencia]

    # Los más "resolubles" primero: con la mejor sugerencia arriba de todo.
    items.sort(key=lambda it: -(it["sugerencias"][0]["score"] if it["sugerencias"] else -1))

    total = len(items)
    skip = (page - 1) * per_page
    items_pagina = items[skip: skip + per_page]

    return {
        "items": items_pagina,
        "total": total,
        "page": page,
        "per_page": per_page,
        "total_pages": max(1, -(-total // per_page)),
        "total_catalogo_remoto": len(productos_remotos),
        "vendor_id": vendor_id,
    }

@pedidosya_router.get("/productos")
async def get_pedidosya_productos(
    branch_id: str = Query(...),
    page: int = Query(1, ge=1),
    per_page: int = Query(50, ge=1, le=200),
    search: Optional[str] = Query(None),
    category_id: Optional[str] = Query(None),
    kind: Optional[str] = Query(None),
    estado: Optional[str] = Query(None),  # "publicado" | "no_publicado"
    en_catalogo: Optional[str] = Query(None),  # "si" | "no"
    alerta: Optional[str] = Query(None),  # "precio" | "margen" | "cualquiera"
    user: User = Depends(require_modulo("pedidosya")),
):
    """Productos de la sucursal elegida, indicando cuáles están activos en el catálogo de PedidosYa.

    El filtro por estado depende del catálogo remoto (no de Mongo), así que acá no se puede paginar
    con skip/limit de Mongo: se trae todo lo que matchea búsqueda/categoría/clase, se cruza con el
    catálogo remoto y recién ahí se filtra por estado y se pagina en memoria."""
    branch = await db.branches.find_one({"id": branch_id, "empresa_id": user.empresa_id})
    if not branch:
        raise HTTPException(status_code=404, detail="Sucursal no encontrada")

    cfg = await _get_pedidosya_config_or_400(user.empresa_id)
    vendor_id = _pedidosya_vendor_id(cfg, branch_id)
    all_items = await _pedidosya_build_catalog_items(user.empresa_id, branch_id, search, category_id, kind, estado, en_catalogo, alerta=alerta)

    total = len(all_items)
    skip = (page - 1) * per_page
    items = all_items[skip: skip + per_page]
    precios_actualizado_en = await _pedidosya_list_prices_updated_at(user.empresa_id, vendor_id)

    return {
        "items": items,
        "total": total,
        "page": page,
        "per_page": per_page,
        "total_pages": max(1, -(-total // per_page)),
        "vendor_id": vendor_id,
        "precios_actualizado_en": precios_actualizado_en,
    }

@pedidosya_router.post("/catalogo/refrescar-precios")
async def refrescar_precios_pedidosya(
    branch_id: str = Query(...),
    user: User = Depends(require_modulo("pedidosya")),
):
    """Dispara a demanda un export de catálogo para refrescar el precio de lista cacheado de esta
    sucursal (en vez de esperar al ciclo periódico de refresco) — útil justo después de cargar/sacar
    una promo en el portal de PedidosYa. El resultado llega después por webhook, no es inmediato."""
    cfg = await _get_pedidosya_config_or_400(user.empresa_id)
    vendor_id = _pedidosya_vendor_id(cfg, branch_id)
    token = await _get_pedidosya_token(user.empresa_id, cfg)
    pending = await db.pedidosya_catalog_exports.find_one({
        "empresa_id": user.empresa_id, "vendor_id": vendor_id, "status": "pending",
    })
    if pending:
        return {"ok": True, "mensaje": "Ya hay un refresco de precios en curso, esperá a que termine."}
    await _pedidosya_request_catalog_export(user.empresa_id, cfg, token, vendor_id)
    return {"ok": True, "mensaje": "Refresco de precios solicitado. Puede tardar unos minutos en reflejarse."}

@pedidosya_router.get("/productos/export")
async def export_pedidosya_productos(
    branch_id: str = Query(...),
    format: str = Query("xlsx"),
    aplicar_a_todos: bool = Query(False),
    search: Optional[str] = Query(None),
    category_id: Optional[str] = Query(None),
    kind: Optional[str] = Query(None),
    estado: Optional[str] = Query(None),  # "publicado" | "no_publicado"
    en_catalogo: Optional[str] = Query(None),  # "si" | "no"
    alerta: Optional[str] = Query(None),  # "precio" | "margen" | "cualquiera"
    user: User = Depends(require_modulo("pedidosya")),
):
    """Exporta a Excel/CSV el mismo listado que ve la pestaña Productos: con `aplicar_a_todos=True`
    ignora los filtros y trae todo el catálogo de la sucursal; si no, respeta búsqueda/categoría/
    clase/estado/en_catalogo/alerta tal como están aplicados en pantalla."""
    branch = await db.branches.find_one({"id": branch_id, "empresa_id": user.empresa_id})
    if not branch:
        raise HTTPException(status_code=404, detail="Sucursal no encontrada")

    if aplicar_a_todos:
        search = category_id = kind = estado = en_catalogo = alerta = None
    items = await _pedidosya_build_catalog_items(user.empresa_id, branch_id, search, category_id, kind, estado, en_catalogo, alerta=alerta)

    categories = await db.categories.find({"empresa_id": user.empresa_id}).to_list(1000)
    cat_map = {c["id"]: c["nombre"] for c in categories}

    rows = []
    for it in items:
        rows.append({
            "producto": it.get("nombre"),
            "codigo_barras": it.get("codigo_barras") or "",
            "sku": it.get("sku") or "",
            "categoria": cat_map.get(it.get("categoria_id"), ""),
            "clase": "Combo" if it.get("kind") == "combo" else "Normal",
            "precio_sucursal": it.get("precio_sucursal"),
            "margen_pedidosya": it.get("margen_pedidosya"),
            "precio_pedidosya": it.get("precio_pedidosya") if it.get("existe_en_pedidosya") else it.get("precio_pedidosya_alta"),
            "en_pedidosya": "Publicado" if it.get("activo_pedidosya") else "No publicado",
        })

    branch_nombre = branch.get("nombre", branch_id).replace(" ", "_")
    return _rows_to_export_response(rows, f"catalogo_pedidosya_{branch_nombre}", format, sheet_name="Catálogo PedidosYa")

async def _pedidosya_catalog_update(empresa_id: str, branch_id: str, product_id: str, patch: dict) -> dict:
    """Actualiza campos (sku) de un producto puntual en el catálogo remoto de PedidosYa (PUT asíncrono).

    La API de catálogo de PedidosYa solo permite ACTUALIZAR productos que ya existen del lado de
    PedidosYa, nunca crearlos. Si el SKU no está en su catálogo, el PUT igual devuelve 202 (queda
    encolado) pero el job falla en forma asíncrona con "Could not find product with given SKU" —
    chequeamos existencia antes para avisar de una al usuario en vez de un falso éxito."""
    branch = await db.branches.find_one({"id": branch_id, "empresa_id": empresa_id})
    if not branch:
        raise HTTPException(status_code=404, detail="Sucursal no encontrada")
    product = await db.products.find_one({"id": product_id, "empresa_id": empresa_id})
    if not product:
        raise HTTPException(status_code=404, detail="Producto no encontrado")
    if not product.get("codigo_barras"):
        raise HTTPException(status_code=400, detail="El producto no tiene código de barras. Es requerido para sincronizar con PedidosYa.")

    cfg = await _get_pedidosya_config_or_400(empresa_id)
    vendor_id = _pedidosya_vendor_id(cfg, branch_id)
    token = await _get_pedidosya_token(empresa_id, cfg)
    base_url = _pedidosya_base_url(cfg.get("environment", "production"))

    sku = _pedidosya_sku(product["codigo_barras"])
    skus_existentes, _, _, _, _, _ = await _pedidosya_fetch_catalog_skus(cfg, token, vendor_id)
    precios_pedidosya, _ = await _pedidosya_fetch_list_prices(empresa_id, cfg, token, vendor_id)
    if sku not in skus_existentes:
        raise HTTPException(
            status_code=400,
            detail=(
                f"El producto con código {product['codigo_barras']} todavía no existe en el catálogo de "
                "PedidosYa para esta sucursal. Por la API solo se pueden actualizar productos que "
                "PedidosYa ya tiene cargados — hay que darlo de alta primero desde el portal de PedidosYa "
                "(o pedírselo a soporte/tu gerente de cuenta) y después sí se puede sincronizar desde acá."
            ),
        )

    payload = {"products": [{"sku": sku, **patch}]}
    try:
        async with httpx.AsyncClient() as client_http:
            resp = await client_http.put(
                f"{base_url}/v2/chains/{cfg['chain_id']}/vendors/{vendor_id}/catalog",
                json=payload,
                headers={"Authorization": f"Bearer {token}"},
                timeout=20,
            )
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Error al conectar con PedidosYa: {e}")

    if resp.status_code != 202:
        raise HTTPException(status_code=502, detail=f"PedidosYa rechazó la actualización ({resp.status_code}): {resp.text[:300]}")

    return {"product": product, "job_data": resp.json(), "precio_anterior": precios_pedidosya.get(sku)}

@pedidosya_router.put("/catalogo/toggle")
async def toggle_pedidosya_producto(data: PedidosYaToggleRequest, user: User = Depends(require_modulo("pedidosya"))):
    """Activa/desactiva un producto puntual en el catálogo de PedidosYa (PUT asíncrono, resultado por webhook)."""
    result = await _pedidosya_catalog_update(user.empresa_id, data.branch_id, data.product_id, {"active": data.activo})
    product = result["product"]
    job_data = result["job_data"]
    await db.pedidosya_sync_log.insert_one({
        "id": str(uuid.uuid4()),
        "empresa_id": user.empresa_id,
        "branch_id": data.branch_id,
        "product_id": data.product_id,
        "sku": _pedidosya_sku(product["codigo_barras"]),
        "activo_solicitado": data.activo,
        "job_id": job_data.get("job_id"),
        "job_status": job_data.get("job_status"),
        "created_at": datetime.now(timezone.utc),
    })
    return {"ok": True, "job_id": job_data.get("job_id"), "job_status": job_data.get("job_status")}

@pedidosya_router.put("/catalogo/precio")
async def actualizar_precio_pedidosya(data: PedidosYaPrecioRequest, request: Request, user: User = Depends(require_modulo("pedidosya"))):
    """Actualiza el precio de un producto puntual en el catálogo de PedidosYa (PUT asíncrono, resultado por webhook)."""
    if data.precio < 0:
        raise HTTPException(status_code=400, detail="El precio no puede ser negativo")
    result = await _pedidosya_catalog_update(user.empresa_id, data.branch_id, data.product_id, {"price": data.precio})
    product = result["product"]
    job_data = result["job_data"]
    bp = await db.branch_products.find_one({"product_id": data.product_id, "branch_id": data.branch_id, "empresa_id": user.empresa_id})
    margen_pedidosya = _calc_margen_pedidosya(bp.get("precio") if bp else None, data.precio)
    if bp:
        update_fields = {"precio_pedidosya_configurado": data.precio}
        if margen_pedidosya is not None:
            update_fields["margen_pedidosya"] = margen_pedidosya
        await db.branch_products.update_one({"id": bp["id"]}, {"$set": update_fields})
    await db.pedidosya_sync_log.insert_one({
        "id": str(uuid.uuid4()),
        "empresa_id": user.empresa_id,
        "branch_id": data.branch_id,
        "product_id": data.product_id,
        "sku": _pedidosya_sku(product["codigo_barras"]),
        "precio_solicitado": data.precio,
        "job_id": job_data.get("job_id"),
        "job_status": job_data.get("job_status"),
        "created_at": datetime.now(timezone.utc),
    })
    await registrar_log_precios(
        user, _audit_origen(request, "pedidosya", "edicion_individual"),
        [{
            "producto_id": data.product_id,
            "sucursal_id": data.branch_id,
            "campo": "precio_pedidosya",
            "valor_anterior": result.get("precio_anterior"),
            "valor_nuevo": data.precio,
        }])
    return {"ok": True, "job_id": job_data.get("job_id"), "job_status": job_data.get("job_status")}

@pedidosya_router.put("/catalogo/precio-alta")
async def guardar_precio_alta_pedidosya(data: PedidosYaPrecioAltaRequest, request: Request, user: User = Depends(require_modulo("pedidosya"))):
    """Guarda localmente el precio con el que se va a dar de alta (función BETA) un producto que todavía
    no existe en el catálogo remoto de PedidosYa. No llama a la API de PedidosYa — recién se usa cuando
    se confirma el alta (ver _pedidosya_alta_bulk_core)."""
    if data.precio <= 0:
        raise HTTPException(status_code=400, detail="El precio debe ser mayor a 0")
    branch = await db.branches.find_one({"id": data.branch_id, "empresa_id": user.empresa_id})
    if not branch:
        raise HTTPException(status_code=404, detail="Sucursal no encontrada")
    bp = await db.branch_products.find_one({"product_id": data.product_id, "branch_id": data.branch_id, "empresa_id": user.empresa_id})
    if not bp:
        raise HTTPException(status_code=400, detail="El producto no tiene precio de venta configurado en esta sucursal todavía.")
    precio_anterior = bp.get("precio_pedidosya_alta")
    update_fields = {"precio_pedidosya_alta": data.precio}
    margen_pedidosya = _calc_margen_pedidosya(bp.get("precio"), data.precio)
    if margen_pedidosya is not None:
        update_fields["margen_pedidosya"] = margen_pedidosya
    await db.branch_products.update_one({"id": bp["id"]}, {"$set": update_fields})
    await registrar_log_precios(
        user, _audit_origen(request, "pedidosya", "edicion_individual"),
        [{
            "producto_id": data.product_id,
            "sucursal_id": data.branch_id,
            "campo": "precio_pedidosya_alta",
            "valor_anterior": precio_anterior,
            "valor_nuevo": data.precio,
        }])
    return {"ok": True}

async def _pedidosya_alta_bulk_core(empresa_id: str, branch_id: str, aplicar_a_todos: bool, product_ids: Optional[List[str]], search: Optional[str], category_id: Optional[str], kind: Optional[str]) -> dict:
    """Da de alta uno o varios productos en el catálogo de PedidosYa usando el endpoint BETA "Add Products"
    de la Partner API (POST /v2/chains/{chain_id}/catalog, nivel cadena, acepta varios productos en un
    solo request). PedidosYa advierte que este endpoint está en acceso anticipado, puede ser inestable y
    recomienda contactar al gerente de cuenta antes de usarlo en producción — lo dejamos igual disponible
    porque permite publicar productos que PedidosYa ya conoce a nivel cadena pero que todavía no están
    asignados a este vendor en particular.

    Solo manda a dar de alta los que todavía NO existen en el catálogo remoto de ese vendor; el resto se
    reporta como omitido. Mandamos los únicos datos que tenemos del producto (sku, nombre, precio, si se
    vende por peso); no tenemos mapeo a las categorías propias de PedidosYa ni imágenes, así que esos
    campos del payload de ejemplo de la documentación quedan afuera."""
    if not aplicar_a_todos and not product_ids:
        raise HTTPException(status_code=400, detail="No hay productos para dar de alta")

    branch = await db.branches.find_one({"id": branch_id, "empresa_id": empresa_id})
    if not branch:
        raise HTTPException(status_code=404, detail="Sucursal no encontrada")

    cfg = await _get_pedidosya_config_or_400(empresa_id)
    vendor_id = _pedidosya_vendor_id(cfg, branch_id)
    token = await _get_pedidosya_token(empresa_id, cfg)
    base_url = _pedidosya_base_url(cfg.get("environment", "production"))
    skus_existentes, _, _, _, _, _ = await _pedidosya_fetch_catalog_skus(cfg, token, vendor_id)

    if aplicar_a_todos:
        query = _pedidosya_build_products_query(empresa_id, search, category_id, kind)
        products = await db.products.find(query).to_list(None)
    else:
        products = await db.products.find({"id": {"$in": product_ids}, "empresa_id": empresa_id}).to_list(len(product_ids))

    bps = await db.branch_products.find({
        "product_id": {"$in": [p["id"] for p in products]},
        "branch_id": branch_id,
        "empresa_id": empresa_id,
    }).to_list(None)
    bp_map = {bp["product_id"]: bp for bp in bps}

    payload_products = []
    actualizados = []
    omitidos = []
    for p in products:
        codigo = p.get("codigo_barras")
        sku = _pedidosya_sku(codigo)
        pid = p.get("id")
        if not codigo:
            omitidos.append({"product_id": pid, "motivo": "Sin código de barras"})
            continue
        if sku in skus_existentes:
            omitidos.append({"product_id": pid, "motivo": "Ya existe en PedidosYa"})
            continue
        bp = bp_map.get(pid)
        precio = bp.get("precio_pedidosya_alta") if bp else None
        if not precio:
            omitidos.append({"product_id": pid, "motivo": "Sin precio de PedidosYa configurado"})
            continue
        payload_products.append({
            "sku": sku,
            "title": {"es_AR": p["nombre"]},
            "barcodes": [sku],
            "price": precio,
            "is_sold_by_weight": p.get("tipo") == "por_peso",
        })
        actualizados.append({"product_id": pid, "sku": sku, "precio": precio})

    if not payload_products:
        return {"ok": True, "actualizados": 0, "detalle": [], "omitidos": omitidos, "job_id": None, "job_status": None, "duplicated_products": []}

    try:
        async with httpx.AsyncClient() as client_http:
            resp = await client_http.post(
                f"{base_url}/v2/chains/{cfg['chain_id']}/catalog",
                json={"vendors": [vendor_id], "products": payload_products},
                headers={"Authorization": f"Bearer {token}"},
                timeout=30,
            )
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Error al conectar con PedidosYa: {e}")

    if resp.status_code == 501:
        raise HTTPException(status_code=502, detail="PedidosYa todavía no habilitó esta función (beta) para tu mercado o cuenta. Consultá con tu gerente de cuenta de PedidosYa.")
    if resp.status_code != 202:
        raise HTTPException(status_code=502, detail=f"PedidosYa rechazó el alta ({resp.status_code}): {resp.text[:300]}")

    configurado_updates = [
        UpdateOne({"id": bp_map[a["product_id"]]["id"]}, {"$set": {"precio_pedidosya_configurado": a["precio"]}})
        for a in actualizados if bp_map.get(a["product_id"])
    ]
    if configurado_updates:
        await db.branch_products.bulk_write(configurado_updates, ordered=False)

    job_data = resp.json()
    await db.pedidosya_sync_log.insert_many([
        {
            "id": str(uuid.uuid4()),
            "empresa_id": empresa_id,
            "branch_id": branch_id,
            "product_id": a["product_id"],
            "sku": a["sku"],
            "alta_solicitada": True,
            "job_id": job_data.get("job_id"),
            "job_status": job_data.get("job_status"),
            "created_at": datetime.now(timezone.utc),
        }
        for a in actualizados
    ])
    return {
        "ok": True,
        "actualizados": len(actualizados),
        "detalle": actualizados,
        "omitidos": omitidos,
        "job_id": job_data.get("job_id"),
        "job_status": job_data.get("job_status"),
        "duplicated_products": job_data.get("duplicated_products", []),
    }

@pedidosya_router.post("/catalogo/alta")
async def dar_alta_pedidosya_producto(data: PedidosYaAltaRequest, user: User = Depends(require_modulo("pedidosya"))):
    """Da de alta un producto puntual en el catálogo de PedidosYa (ver _pedidosya_alta_bulk_core)."""
    result = await _pedidosya_alta_bulk_core(user.empresa_id, data.branch_id, False, [data.product_id], None, None, None)
    if result["actualizados"] == 0:
        motivo = result["omitidos"][0]["motivo"] if result["omitidos"] else "No se pudo dar de alta"
        raise HTTPException(status_code=400, detail=motivo)
    return {
        "ok": True,
        "job_id": result["job_id"],
        "job_status": result["job_status"],
        "duplicated_products": result["duplicated_products"],
    }

@pedidosya_router.post("/catalogo/alta-bulk")
async def dar_alta_pedidosya_producto_bulk(data: PedidosYaBulkAltaRequest, user: User = Depends(require_modulo("pedidosya"))):
    """Da de alta varios productos a la vez en el catálogo de PedidosYa (ver _pedidosya_alta_bulk_core)."""
    return await _pedidosya_alta_bulk_core(
        user.empresa_id, data.branch_id, data.aplicar_a_todos, data.product_ids, data.search, data.category_id, data.kind
    )

@pedidosya_router.put("/catalogo/precio-bulk")
async def actualizar_precio_pedidosya_bulk(data: PedidosYaBulkPrecioRequest, request: Request, user: User = Depends(require_modulo("pedidosya"))):
    """Incrementa/decrementa por porcentaje el precio en PedidosYa de varios productos a la vez (un solo PUT asíncrono).

    El nuevo precio se calcula del lado del servidor a partir del precio que PedidosYa tiene hoy para
    cada SKU, así que funciona igual si los productos vienen de una selección manual (`product_ids`,
    acumulada entre páginas del listado) que si se pide aplicar a todos los que matchean los filtros
    actuales (`aplicar_a_todos`)."""
    if data.tipo not in ("incrementar", "decrementar"):
        raise HTTPException(status_code=400, detail="tipo debe ser 'incrementar' o 'decrementar'")
    if data.valor is None or data.valor <= 0:
        raise HTTPException(status_code=400, detail="El porcentaje debe ser mayor a 0")
    if not data.aplicar_a_todos and not data.product_ids:
        raise HTTPException(status_code=400, detail="No hay productos para actualizar")

    branch = await db.branches.find_one({"id": data.branch_id, "empresa_id": user.empresa_id})
    if not branch:
        raise HTTPException(status_code=404, detail="Sucursal no encontrada")

    cfg = await _get_pedidosya_config_or_400(user.empresa_id)
    vendor_id = _pedidosya_vendor_id(cfg, data.branch_id)
    token = await _get_pedidosya_token(user.empresa_id, cfg)
    base_url = _pedidosya_base_url(cfg.get("environment", "production"))
    skus_existentes, skus_activos, _, _, _, _ = await _pedidosya_fetch_catalog_skus(cfg, token, vendor_id)
    # Precio de lista cacheado (export), no el que devuelve el GET de /catalog: ese puede venir con
    # descuento si el SKU tiene una promo activa en PedidosYa, y aplicar el % sobre un precio ya
    # rebajado compondría el error en vez de corregirlo.
    precios_pedidosya, _ = await _pedidosya_fetch_list_prices(user.empresa_id, cfg, token, vendor_id)

    if data.aplicar_a_todos:
        query = _pedidosya_build_products_query(user.empresa_id, data.search, data.category_id, data.kind)
        products = await db.products.find(query).to_list(None)
    else:
        products = await db.products.find({"id": {"$in": data.product_ids}, "empresa_id": user.empresa_id}).to_list(len(data.product_ids))

    factor = (1 + data.valor / 100) if data.tipo == "incrementar" else (1 - data.valor / 100)

    payload_products = []
    actualizados = []
    omitidos = []
    for p in products:
        codigo = p.get("codigo_barras")
        sku = _pedidosya_sku(codigo)
        pid = p.get("id")
        if not codigo:
            omitidos.append({"product_id": pid, "motivo": "Sin código de barras"})
            continue
        if sku not in skus_existentes:
            omitidos.append({"product_id": pid, "motivo": "No existe en PedidosYa"})
            continue
        if data.aplicar_a_todos:
            activo_pedidosya = sku in skus_activos
            if data.estado == "publicado" and not activo_pedidosya:
                continue
            if data.estado == "no_publicado" and activo_pedidosya:
                continue
        precio_actual = precios_pedidosya.get(sku)
        if precio_actual is None:
            omitidos.append({"product_id": pid, "motivo": "Sin precio en PedidosYa"})
            continue
        nuevo_precio = round(max(0, precio_actual * factor), 2)
        payload_products.append({"sku": sku, "price": nuevo_precio})
        actualizados.append({"product_id": pid, "sku": sku, "precio": nuevo_precio, "precio_anterior": precio_actual})

    if not payload_products:
        return {"ok": True, "actualizados": 0, "detalle": [], "omitidos": omitidos, "job_id": None, "job_status": None}

    try:
        async with httpx.AsyncClient() as client_http:
            resp = await client_http.put(
                f"{base_url}/v2/chains/{cfg['chain_id']}/vendors/{vendor_id}/catalog",
                json={"products": payload_products},
                headers={"Authorization": f"Bearer {token}"},
                timeout=30,
            )
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Error al conectar con PedidosYa: {e}")

    if resp.status_code != 202:
        raise HTTPException(status_code=502, detail=f"PedidosYa rechazó la actualización ({resp.status_code}): {resp.text[:300]}")

    bps_actualizados = await db.branch_products.find({
        "product_id": {"$in": [a["product_id"] for a in actualizados]},
        "branch_id": data.branch_id,
        "empresa_id": user.empresa_id,
    }).to_list(None)
    bp_by_pid = {bp["product_id"]: bp for bp in bps_actualizados}
    margen_updates = []
    for a in actualizados:
        bp = bp_by_pid.get(a["product_id"])
        if not bp:
            continue
        update_fields = {"precio_pedidosya_configurado": a["precio"]}
        margen_pedidosya = _calc_margen_pedidosya(bp.get("precio"), a["precio"])
        if margen_pedidosya is not None:
            update_fields["margen_pedidosya"] = margen_pedidosya
        margen_updates.append(UpdateOne({"id": bp["id"]}, {"$set": update_fields}))
    if margen_updates:
        await db.branch_products.bulk_write(margen_updates, ordered=False)

    job_data = resp.json()
    await db.pedidosya_sync_log.insert_many([
        {
            "id": str(uuid.uuid4()),
            "empresa_id": user.empresa_id,
            "branch_id": data.branch_id,
            "product_id": a["product_id"],
            "sku": a["sku"],
            "precio_solicitado": a["precio"],
            "job_id": job_data.get("job_id"),
            "job_status": job_data.get("job_status"),
            "created_at": datetime.now(timezone.utc),
        }
        for a in actualizados
    ])
    await registrar_log_precios(
        user, _audit_origen(request, "pedidosya", "edicion_masiva"),
        [{
            "producto_id": a["product_id"],
            "sucursal_id": data.branch_id,
            "campo": "precio_pedidosya",
            "valor_anterior": a["precio_anterior"],
            "valor_nuevo": a["precio"],
        } for a in actualizados],
        detalle=f"{'Incremento' if data.tipo == 'incrementar' else 'Decremento'} {data.valor}%")
    return {
        "ok": True,
        "actualizados": len(actualizados),
        "detalle": actualizados,
        "omitidos": omitidos,
        "job_id": job_data.get("job_id"),
        "job_status": job_data.get("job_status"),
    }

@pedidosya_router.post("/catalogo/precio-sugerido")
async def precio_sugerido_pedidosya(data: PedidosYaPrecioSugeridoRequest, user: User = Depends(require_modulo("pedidosya"))):
    """Tras repreciar productos en una sucursal (p.ej. al aplicar una compra), dice cuáles de ellos
    están publicados en PedidosYa y necesitan actualizar también su precio ahí para mantener el
    margen guardado (margen_pedidosya) sobre el nuevo precio de venta. Solo informa — no modifica nada,
    ni acá ni en PedidosYa; lo hace /catalogo/precio-absoluto-bulk cuando el usuario confirma."""
    if not data.items:
        return {"items": []}
    product_ids = [it.product_id for it in data.items]
    precio_nuevo_by_pid = {it.product_id: it.precio_nuevo for it in data.items}
    catalog_items = await _pedidosya_build_catalog_items(
        user.empresa_id, data.branch_id, None, None, None, None, None, product_ids=product_ids
    )
    result = []
    for it in catalog_items:
        if not it["activo_pedidosya"] or it["margen_pedidosya"] is None:
            continue
        precio_nuevo_sucursal = precio_nuevo_by_pid.get(it["product_id"])
        if precio_nuevo_sucursal is None:
            continue
        precio_pedidosya_sugerido = round(precio_nuevo_sucursal * (1 + it["margen_pedidosya"] / 100), 2)
        precio_pedidosya_actual = it["precio_pedidosya"]
        if precio_pedidosya_actual is not None and abs(precio_pedidosya_sugerido - float(precio_pedidosya_actual)) < 0.01:
            continue  # ya está al precio que corresponde, no hace falta tocarlo
        result.append({
            "product_id": it["product_id"],
            "nombre": it["nombre"],
            "categoria_id": it["categoria_id"],
            "imagen_pedidosya": it["imagen_pedidosya"],
            "precio_pedidosya_actual": precio_pedidosya_actual,
            "precio_pedidosya_sugerido": precio_pedidosya_sugerido,
            "margen_pedidosya": it["margen_pedidosya"],
        })
    return {"items": result}

@pedidosya_router.put("/catalogo/precio-absoluto-bulk")
async def actualizar_precio_absoluto_pedidosya_bulk(data: PedidosYaPrecioAbsolutoBulkRequest, request: Request, user: User = Depends(require_modulo("pedidosya"))):
    """Aplica precios absolutos puntuales (cada producto con su propio precio final) en PedidosYa, en
    un solo PUT. A diferencia de /catalogo/precio-bulk (que aplica un % parejo sobre el precio vigente),
    acá cada producto ya trae su precio de destino calculado — se usa tras /catalogo/precio-sugerido."""
    if not data.items:
        raise HTTPException(status_code=400, detail="No hay productos para actualizar")
    branch = await db.branches.find_one({"id": data.branch_id, "empresa_id": user.empresa_id})
    if not branch:
        raise HTTPException(status_code=404, detail="Sucursal no encontrada")

    cfg = await _get_pedidosya_config_or_400(user.empresa_id)
    vendor_id = _pedidosya_vendor_id(cfg, data.branch_id)
    token = await _get_pedidosya_token(user.empresa_id, cfg)
    base_url = _pedidosya_base_url(cfg.get("environment", "production"))
    skus_existentes, _, _, _, _, _ = await _pedidosya_fetch_catalog_skus(cfg, token, vendor_id)
    precios_pedidosya, _ = await _pedidosya_fetch_list_prices(user.empresa_id, cfg, token, vendor_id)

    product_ids = [it.product_id for it in data.items]
    precio_by_pid = {it.product_id: it.precio for it in data.items}
    products = await db.products.find({"id": {"$in": product_ids}, "empresa_id": user.empresa_id}).to_list(len(product_ids))

    payload_products = []
    actualizados = []
    omitidos = []
    for p in products:
        pid = p.get("id")
        codigo = p.get("codigo_barras")
        sku = _pedidosya_sku(codigo)
        if not codigo:
            omitidos.append({"product_id": pid, "motivo": "Sin código de barras"})
            continue
        if sku not in skus_existentes:
            omitidos.append({"product_id": pid, "motivo": "No existe en PedidosYa"})
            continue
        precio = precio_by_pid.get(pid)
        if precio is None or precio < 0:
            omitidos.append({"product_id": pid, "motivo": "Precio inválido"})
            continue
        precio = round(precio, 2)
        payload_products.append({"sku": sku, "price": precio})
        actualizados.append({"product_id": pid, "sku": sku, "precio": precio, "precio_anterior": precios_pedidosya.get(sku)})

    if not payload_products:
        return {"ok": True, "actualizados": 0, "detalle": [], "omitidos": omitidos, "job_id": None, "job_status": None}

    try:
        async with httpx.AsyncClient() as client_http:
            resp = await client_http.put(
                f"{base_url}/v2/chains/{cfg['chain_id']}/vendors/{vendor_id}/catalog",
                json={"products": payload_products},
                headers={"Authorization": f"Bearer {token}"},
                timeout=30,
            )
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Error al conectar con PedidosYa: {e}")

    if resp.status_code != 202:
        raise HTTPException(status_code=502, detail=f"PedidosYa rechazó la actualización ({resp.status_code}): {resp.text[:300]}")

    bps_actualizados = await db.branch_products.find({
        "product_id": {"$in": [a["product_id"] for a in actualizados]},
        "branch_id": data.branch_id,
        "empresa_id": user.empresa_id,
    }).to_list(None)
    bp_by_pid = {bp["product_id"]: bp for bp in bps_actualizados}
    margen_updates = []
    for a in actualizados:
        bp = bp_by_pid.get(a["product_id"])
        if not bp:
            continue
        update_fields = {"precio_pedidosya_configurado": a["precio"]}
        margen_pedidosya = _calc_margen_pedidosya(bp.get("precio"), a["precio"])
        if margen_pedidosya is not None:
            update_fields["margen_pedidosya"] = margen_pedidosya
        margen_updates.append(UpdateOne({"id": bp["id"]}, {"$set": update_fields}))
    if margen_updates:
        await db.branch_products.bulk_write(margen_updates, ordered=False)

    job_data = resp.json()
    await db.pedidosya_sync_log.insert_many([
        {
            "id": str(uuid.uuid4()),
            "empresa_id": user.empresa_id,
            "branch_id": data.branch_id,
            "product_id": a["product_id"],
            "sku": a["sku"],
            "precio_solicitado": a["precio"],
            "job_id": job_data.get("job_id"),
            "job_status": job_data.get("job_status"),
            "created_at": datetime.now(timezone.utc),
        }
        for a in actualizados
    ])
    await registrar_log_precios(
        user, _audit_origen(request, "pedidosya", "edicion_masiva"),
        [{
            "producto_id": a["product_id"],
            "sucursal_id": data.branch_id,
            "campo": "precio_pedidosya",
            "valor_anterior": a["precio_anterior"],
            "valor_nuevo": a["precio"],
        } for a in actualizados])
    return {
        "ok": True,
        "actualizados": len(actualizados),
        "detalle": actualizados,
        "omitidos": omitidos,
        "job_id": job_data.get("job_id"),
        "job_status": job_data.get("job_status"),
    }

@pedidosya_router.put("/catalogo/toggle-bulk")
async def toggle_pedidosya_producto_bulk(data: PedidosYaBulkToggleRequest, user: User = Depends(require_modulo("pedidosya"))):
    """Activa/desactiva varios productos a la vez en el catálogo de PedidosYa (un solo PUT asíncrono).

    Igual que el bulk de precio, acepta una lista explícita de `product_ids` (acumulada entre páginas
    de la selección manual) o `aplicar_a_todos` con los filtros actuales del listado."""
    if not data.aplicar_a_todos and not data.product_ids:
        raise HTTPException(status_code=400, detail="No hay productos para actualizar")

    branch = await db.branches.find_one({"id": data.branch_id, "empresa_id": user.empresa_id})
    if not branch:
        raise HTTPException(status_code=404, detail="Sucursal no encontrada")

    cfg = await _get_pedidosya_config_or_400(user.empresa_id)
    vendor_id = _pedidosya_vendor_id(cfg, data.branch_id)
    token = await _get_pedidosya_token(user.empresa_id, cfg)
    base_url = _pedidosya_base_url(cfg.get("environment", "production"))
    skus_existentes, skus_activos, _, _, _, _ = await _pedidosya_fetch_catalog_skus(cfg, token, vendor_id)

    if data.aplicar_a_todos:
        query = _pedidosya_build_products_query(user.empresa_id, data.search, data.category_id, data.kind)
        products = await db.products.find(query).to_list(None)
    else:
        products = await db.products.find({"id": {"$in": data.product_ids}, "empresa_id": user.empresa_id}).to_list(len(data.product_ids))

    payload_products = []
    actualizados = []
    omitidos = []
    for p in products:
        codigo = p.get("codigo_barras")
        sku = _pedidosya_sku(codigo)
        pid = p.get("id")
        if not codigo:
            omitidos.append({"product_id": pid, "motivo": "Sin código de barras"})
            continue
        if sku not in skus_existentes:
            omitidos.append({"product_id": pid, "motivo": "No existe en PedidosYa"})
            continue
        if data.aplicar_a_todos:
            activo_pedidosya = sku in skus_activos
            if data.estado == "publicado" and not activo_pedidosya:
                continue
            if data.estado == "no_publicado" and activo_pedidosya:
                continue
        payload_products.append({"sku": sku, "active": data.activo})
        actualizados.append({"product_id": pid, "sku": sku})

    if not payload_products:
        return {"ok": True, "actualizados": 0, "detalle": [], "omitidos": omitidos, "job_id": None, "job_status": None}

    try:
        async with httpx.AsyncClient() as client_http:
            resp = await client_http.put(
                f"{base_url}/v2/chains/{cfg['chain_id']}/vendors/{vendor_id}/catalog",
                json={"products": payload_products},
                headers={"Authorization": f"Bearer {token}"},
                timeout=30,
            )
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Error al conectar con PedidosYa: {e}")

    if resp.status_code != 202:
        raise HTTPException(status_code=502, detail=f"PedidosYa rechazó la actualización ({resp.status_code}): {resp.text[:300]}")

    job_data = resp.json()
    await db.pedidosya_sync_log.insert_many([
        {
            "id": str(uuid.uuid4()),
            "empresa_id": user.empresa_id,
            "branch_id": data.branch_id,
            "product_id": a["product_id"],
            "sku": a["sku"],
            "activo_solicitado": data.activo,
            "job_id": job_data.get("job_id"),
            "job_status": job_data.get("job_status"),
            "created_at": datetime.now(timezone.utc),
        }
        for a in actualizados
    ])
    return {
        "ok": True,
        "actualizados": len(actualizados),
        "detalle": actualizados,
        "omitidos": omitidos,
        "job_id": job_data.get("job_id"),
        "job_status": job_data.get("job_status"),
    }

_pedidosya_webhook_security = HTTPBasic(auto_error=False)

@pedidosya_router.post("/webhook/{empresa_id}")
async def pedidosya_webhook(
    empresa_id: str,
    request: Request,
    credentials: Optional[HTTPBasicCredentials] = Depends(_pedidosya_webhook_security),
):
    """Recibe el resultado asíncrono de una actualización de catálogo. Lo llama PedidosYa, no un usuario logueado:
    se autentica con HTTP Basic contra el webhook_secret configurado para esta empresa."""
    cfg = await db.pedidosya_config.find_one({"empresa_id": empresa_id})
    if not cfg or not cfg.get("webhook_secret_encrypted"):
        raise HTTPException(status_code=404, detail="Not found")

    expected_secret = decrypt_private_key(cfg["webhook_secret_encrypted"], SECRET_KEY).decode()
    valid = bool(credentials) and secrets.compare_digest(credentials.password, expected_secret)
    if not valid:
        raise HTTPException(status_code=401, detail="Unauthorized", headers={"WWW-Authenticate": "Basic"})

    body = await request.json()
    await db.pedidosya_webhook_logs.insert_one({
        "id": str(uuid.uuid4()),
        "empresa_id": empresa_id,
        "job_id": body.get("job_id"),
        "status": body.get("status"),
        "platform_vendor_id": body.get("platform_vendor_id"),
        "download_url": body.get("download_url"),
        "received_at": datetime.now(timezone.utc),
    })
    if body.get("job_id"):
        await db.pedidosya_sync_log.update_many(
            {"empresa_id": empresa_id, "job_id": body.get("job_id")},
            {"$set": {"job_status": body.get("status")}}
        )
        export_job = await db.pedidosya_catalog_exports.find_one({
            "empresa_id": empresa_id, "job_id": body.get("job_id"), "status": "pending",
        })
        if export_job:
            download_url = body.get("download_url")
            if download_url:
                await _pedidosya_process_catalog_export_result(export_job, download_url)
            else:
                # Sin download_url: job terminó sin éxito (ej. "failed") o todavía no trae el resultado.
                # No lo marcamos como completed para no perder el próximo intento del refresco periódico.
                await db.pedidosya_catalog_exports.update_one(
                    {"id": export_job["id"]},
                    {"$set": {"status": "failed"}},
                )
    return {"ok": True}


# Include the router in the main app
app.include_router(api_router)
app.include_router(owner_router)
app.include_router(afip_router)
app.include_router(pedidosya_router)

origins = os.environ.get("CORS_ORIGINS", "")
allow_origins = [o.strip() for o in origins.split(",") if o.strip()]
is_wildcard = allow_origins == ["*"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allow_origins,
    allow_origin_regex=r".*" if is_wildcard else None,
    allow_credentials=not is_wildcard,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

@app.on_event("startup")
async def startup_tasks():
    try:
        await db.command({
            "createIndexes": "products",
            "indexes": [{"key": {"empresa_id": 1, "sku": 1}, "name": "empresa_id_1_sku_1", "unique": True, "sparse": True}]
        })
    except Exception as _e:
        logger.error(f"FAILED to create sku sparse index: {_e}")

    async def periodic_alerts():
        while True:
            try:
                await generar_alertas_vencimiento()
            except Exception as e:
                logger.error(f"Error generando alertas: {e}")
            await asyncio.sleep(24 * 60 * 60)  # cada 24 horas
    asyncio.create_task(periodic_alerts())

    async def periodic_pedidosya_catalog_export():
        """Dispara un export de catálogo por cada vendor configurado, para mantener fresco el cache de
        precios de lista (pedidosya_catalog_prices) sin depender de que alguien abra la pantalla de
        Productos. El resultado real llega después por el webhook."""
        while True:
            try:
                configs = await db.pedidosya_config.find({
                    "chain_id": {"$ne": None}, "client_id": {"$ne": None}, "client_secret_encrypted": {"$ne": None},
                }).to_list(None)
                for cfg in configs:
                    for v in cfg.get("vendors", []):
                        vendor_id = v.get("vendor_id")
                        if not vendor_id:
                            continue
                        try:
                            token = await _get_pedidosya_token(cfg["empresa_id"], cfg)
                            await _pedidosya_request_catalog_export(cfg["empresa_id"], cfg, token, vendor_id)
                        except Exception as e:
                            logger.warning(f"Error refrescando precios de lista de PedidosYa (empresa {cfg['empresa_id']}, vendor {vendor_id}): {e}")
            except Exception as e:
                logger.error(f"Error en periodic_pedidosya_catalog_export: {e}")
            await asyncio.sleep(_PEDIDOSYA_LIST_PRICE_TTL.total_seconds())
    asyncio.create_task(periodic_pedidosya_catalog_export())

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
