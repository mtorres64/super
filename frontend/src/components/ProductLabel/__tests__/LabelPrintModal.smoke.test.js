import React from 'react';
import { render, screen, within, fireEvent } from '@testing-library/react';
import LabelPrintModal from '../LabelPrintModal';

const productos = [
  { id: '1', nombre: 'ACEITE FINCA EL LAZO X900CC', categoria_nombre: 'INFUSIONES', codigo_barras: '7798374760011', precio: 2150 },
  { id: '2', nombre: 'GALLETITAS SURTIDAS', categoria_nombre: 'SNACKS', codigo_barras: '7790310985137', precio: 570 },
];

const printArea = () => document.querySelector('#label-print-area');

test('renders labels with name, price and barcode for each product', () => {
  render(<LabelPrintModal productos={productos} onClose={() => {}} />);
  const area = within(printArea());
  expect(area.getByText('ACEITE FINCA EL LAZO X900CC')).toBeInTheDocument();
  expect(area.getByText('GALLETITAS SURTIDAS')).toBeInTheDocument();
  expect(area.getByText('$2.150,00')).toBeInTheDocument();
  expect(printArea().querySelectorAll('svg').length).toBe(2);
});

test('toggling "mostrar precio" off hides the price', () => {
  render(<LabelPrintModal productos={productos} onClose={() => {}} />);
  expect(within(printArea()).getByText('$2.150,00')).toBeInTheDocument();
  screen.getByLabelText('Mostrar precio').click();
  expect(within(printArea()).queryByText('$2.150,00')).not.toBeInTheDocument();
});

test('setting a quantity prints that many copies of the product', () => {
  render(<LabelPrintModal productos={[productos[0]]} onClose={() => {}} />);
  expect(printArea().querySelectorAll('svg').length).toBe(1);
  const cantidadInput = screen.getByLabelText('Cantidad de copias');
  fireEvent.change(cantidadInput, { target: { value: '12' } });
  expect(printArea().querySelectorAll('svg').length).toBe(12);
  expect(screen.getByText('Imprimir etiquetas (12)')).toBeInTheDocument();
});

test('changing the name/price font size inputs updates the printed label', () => {
  render(<LabelPrintModal productos={[productos[0]]} onClose={() => {}} />);
  const nombreEl = within(printArea()).getByText('ACEITE FINCA EL LAZO X900CC');
  const precioEl = within(printArea()).getByText('$2.150,00');

  fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: '40' } });
  fireEvent.change(screen.getByLabelText('Precio'), { target: { value: '50' } });

  expect(nombreEl.style.fontSize).toBe('40px');
  expect(precioEl.style.fontSize).toBe('50px');
});

test('groups labels into fixed-width rows so a row never splits across pages', () => {
  render(<LabelPrintModal productos={[productos[0]]} onClose={() => {}} />);
  fireEvent.change(screen.getByLabelText('Cantidad de copias'), { target: { value: '12' } });

  // Tamaño "mediano" (45mm) en una hoja A4 (190mm de ancho útil) entran 4 por fila.
  const rows = printArea().querySelectorAll('.product-label-row');
  expect(rows.length).toBe(3);
  expect(rows[0].querySelectorAll('.product-label').length).toBe(4);
  expect(rows[2].querySelectorAll('.product-label').length).toBe(4);
});

test('toggling "mostrar líneas de corte" adds/removes the grid-line class', () => {
  render(<LabelPrintModal productos={[productos[0]]} onClose={() => {}} />);
  const firstLabel = printArea().querySelector('.product-label');
  expect(firstLabel.classList.contains('product-label--lineas')).toBe(true);

  screen.getByLabelText('Mostrar líneas de corte').click();
  expect(printArea().querySelector('.product-label').classList.contains('product-label--lineas')).toBe(false);
});

test('"precio en color" checkbox defaults off (precio en negro)', () => {
  render(<LabelPrintModal productos={[productos[0]]} onClose={() => {}} />);
  expect(screen.getByLabelText('Precio en color (si no, blanco y negro)').checked).toBe(false);
});
