// Synthetic data: suppliers, tax IDs, products and prices are invented for the demo.
window.SAMPLE = {
  purchaseOrders: [
    { number: 'PO-1001', date: '2026-11-10', supplierName: 'Tornillos del Valles SL', supplierTaxId: 'B00000018', lines: [
      { sku: 'TOR-M8-40', description: 'Tornillo M8x40 DIN 933 (caja 200)', qty: 12, unitPrice: 18.4 },
      { sku: 'ARA-M8', description: 'Arandela M8 DIN 125 (caja 500)', qty: 4, unitPrice: 9.75 }] },
    { number: 'PO-1002', date: '2026-11-12', supplierName: 'Embalajes Montseny SA', supplierTaxId: 'A00000026', lines: [
      { sku: 'CAJ-604040', description: 'Caja carton 60x40x40', qty: 300, unitPrice: 1.12 },
      { sku: 'FILM-23', description: 'Film estirable 23 micras', qty: 20, unitPrice: 6.9 }] },
    { number: 'PO-1003', date: '2026-11-14', supplierName: 'Quimicas Besos SL', supplierTaxId: 'B00000034', lines: [
      { sku: 'DES-25', description: 'Desengrasante industrial 25 L', qty: 8, unitPrice: 41.5 },
      { sku: 'GUA-NIT-100', description: 'Guantes nitrilo (caja 100)', qty: 10, unitPrice: 7.2 }] },
    { number: 'PO-1004', date: '2026-11-17', supplierName: 'Palets Llobregat SL', supplierTaxId: 'B00000042', lines: [
      { sku: 'PAL-EUR', description: 'Palet europeo reutilizado 1200x800', qty: 200, unitPrice: 6.5 }] },
    { number: 'PO-1005', date: '2026-11-20', supplierName: 'Lubricantes Ter SL', supplierTaxId: 'B00000059', lines: [
      { sku: 'ACE-HID-46', description: 'Aceite hidraulico ISO 46 bidon 20 L', qty: 6, unitPrice: 58 },
      { sku: 'GRA-LIT', description: 'Grasa de litio cartucho 400 g', qty: 24, unitPrice: 3.1 }] },
    { number: 'PO-1006', date: '2026-11-27', supplierName: 'Tornillos del Valles SL', supplierTaxId: 'B00000018', lines: [
      { sku: 'TUE-M8', description: 'Tuerca M8 DIN 934 (caja 500)', qty: 6, unitPrice: 11.2 }] }
  ],
  deliveryNotes: [
    { number: 'ALB-7711', date: '2026-11-18', poNumber: 'PO-1001', supplierTaxId: 'B00000018', lines: [{ sku: 'TOR-M8-40', description: 'Tornillo M8x40', qty: 12 }, { sku: 'ARA-M8', description: 'Arandela M8', qty: 4 }] },
    { number: 'A-20331', date: '2026-11-19', poNumber: 'PO-1002', supplierTaxId: 'A00000026', lines: [{ sku: 'CAJ-604040', description: 'Caja carton 60x40x40', qty: 240 }, { sku: 'FILM-23', description: 'Film estirable', qty: 20 }] },
    { number: 'QB-A-551', date: '2026-11-21', poNumber: 'PO 1003', supplierTaxId: 'B00000034', lines: [{ sku: 'DES-25', description: 'Desengrasante 25 L', qty: 8 }, { sku: 'GUA-NIT-100', description: 'Guantes nitrilo', qty: 10 }] },
    { number: 'PL-0098', date: '2026-11-24', poNumber: 'PO-1004', supplierTaxId: 'B00000042', lines: [{ sku: 'PAL-EUR', description: 'Palet europeo', qty: 100 }] },
    { number: 'PL-0104', date: '2026-12-01', poNumber: 'PO-1004', supplierTaxId: 'B00000042', lines: [{ sku: 'PAL-EUR', description: 'Palet europeo', qty: 50 }] },
    { number: 'LT-3302', date: '2026-11-28', poNumber: 'PO-1005', supplierTaxId: 'B00000059', lines: [{ sku: 'ACE-HID-46', description: 'Aceite hidraulico ISO 46', qty: 6 }, { sku: 'GRA-LIT', description: 'Grasa de litio', qty: 30 }] },
    { number: 'ALB-7790', date: '2026-12-03', poNumber: 'PO-1006', supplierTaxId: 'B00000018', lines: [{ sku: 'TUE-M8', description: 'Tuerca M8', qty: 6 }] }
  ],
  invoices: [
    { number: 'F-2026-0412', date: '2026-11-26', poNumber: 'PO-1001', supplierTaxId: 'B00000018', lines: [{ sku: 'TOR-M8-40', description: 'Tornillo M8x40 DIN 933 (caja 200)', qty: 12, unitPrice: 18.4 }, { sku: 'ARA-M8', description: 'Arandela M8 DIN 125 (caja 500)', qty: 4, unitPrice: 9.75 }] },
    { number: 'EM/8841', date: '2026-11-30', poNumber: 'PO-1002', supplierTaxId: 'A00000026', lines: [{ sku: 'CAJ-604040', description: 'Caja carton 60x40x40', qty: 300, unitPrice: 1.12 }, { sku: 'FILM-23', description: 'Film estirable 23 micras', qty: 20, unitPrice: 6.9 }] },
    { number: 'QB-7730', date: '2026-12-02', poNumber: 'PO-1003', supplierTaxId: 'B00000034', lines: [{ sku: 'DES-25', description: 'Desengrasante industrial 25 L', qty: 8, unitPrice: 44.9 }, { sku: 'GUA-NIT-100', description: 'Guantes nitrilo (caja 100)', qty: 10, unitPrice: 7.2 }] },
    { number: 'PLL-2231', date: '2026-12-02', supplierTaxId: 'B00000042', lines: [{ description: 'Palet europeo reutilizado', qty: 150, unitPrice: 6.5 }] },
    { number: 'LT-F-0920', date: '2026-12-01', poNumber: 'PO-1005', supplierTaxId: 'B00000059', lines: [{ sku: 'ACE-HID-46', description: 'Aceite hidraulico ISO 46 bidon 20 L', qty: 6, unitPrice: 58 }, { sku: 'GRA-LIT', description: 'Grasa de litio cartucho 400 g', qty: 30, unitPrice: 3.1 }, { description: 'Gestion de residuos y envases', qty: 1, unitPrice: 35 }] },
    { number: 'SG-118', date: '2026-12-03', supplierTaxId: 'B00000067', supplierName: 'Servicios Garraf SL', lines: [{ description: 'Limpieza de nave industrial', qty: 1, unitPrice: 420 }] }
  ]
};
