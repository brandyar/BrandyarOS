import crypto from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  catalogItems,
  financeQuotes,
  invoices,
  parties,
  salesOrders,
  workspaces,
} from '../db/schema.ts';
import { getWorkspaceFxRates, isSupportedCurrency, microsToRate } from './fxService.ts';
import {
  getTaxTreatmentLegalNote,
  isInvoiceTaxTreatment,
  type InvoiceTaxTreatment,
} from '../lib/internationalTax.ts';
import type { CurrencyCode } from '../types/os.ts';

export interface EInvoiceLine {
  id: string;
  description: string;
  quantity: number;
  unitPriceCurrency: number;
  lineTotalCurrency: number;
}

export interface EInvoiceContext {
  invoiceId: string;
  invoiceNumber: string;
  invoiceUuid: string;
  issueDateIso: string; // YYYY-MM-DD
  issueTimestampIso: string; // YYYY-MM-DDTHH:mm:ssZ
  dueDateIso: string; // YYYY-MM-DD
  currencyCode: CurrencyCode;
  isoCurrencyCode: string; // ISO 4217 (e.g. IRR for IRT)
  fxRate: number;
  taxRatePercent: number;
  taxTreatment: InvoiceTaxTreatment;
  taxExemptNote: string | null;
  subtotalAmount: number;
  taxAmount: number;
  totalAmount: number;
  paidAmount: number;
  payableAmount: number;
  supplier: {
    legalName: string;
    taxId: string;
    countryCode: string;
    address: string;
    email: string;
    phone: string;
    paymentNote: string;
  };
  customer: {
    name: string;
    taxId: string;
    countryCode: string;
    city: string;
    email: string;
    phone: string;
  };
  lines: EInvoiceLine[];
}

export function escapeXml(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function sanitizeFilenamePart(raw: string): string {
  const cleaned = raw.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  return (cleaned || 'invoice').slice(0, 48);
}

function toIsoDate(dt: Date): string {
  return dt.toISOString().slice(0, 10);
}

function toIsoTimestampZ(dt: Date): string {
  return dt.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function toIso4217(code: CurrencyCode): string {
  return code === 'IRT' ? 'IRR' : code;
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function fmtAmount(value: number): string {
  return roundMoney(value).toFixed(2);
}

function deterministicUuid(seed: string): string {
  const hash = crypto.createHash('sha256').update(seed).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

function mapTaxCategory(treatment: InvoiceTaxTreatment, taxRatePercent: number): {
  id: 'S' | 'AE' | 'Z' | 'E';
  exemptionCode?: string;
} {
  if (treatment === 'reverse_charge') {
    return { id: 'AE', exemptionCode: 'VATEX-EU-AE' };
  }
  if (treatment === 'zero_rated_export') {
    return { id: 'Z', exemptionCode: 'VATEX-EU-G' };
  }
  if (treatment === 'exempt') {
    return { id: 'E', exemptionCode: 'VATEX-EU-O' };
  }
  if (taxRatePercent <= 0) {
    return { id: 'Z' };
  }
  return { id: 'S' };
}

export async function loadInvoiceForEInvoice(
  workspaceId: string,
  invoiceId: string,
): Promise<EInvoiceContext> {
  const [ws] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);
  if (!ws) throw new Error('Workspace not found.');

  const [inv] = await db
    .select()
    .from(invoices)
    .where(and(eq(invoices.workspaceId, workspaceId), eq(invoices.id, invoiceId)))
    .limit(1);
  if (!inv) throw new Error('Invoice not found.');

  const [party] = await db
    .select()
    .from(parties)
    .where(and(eq(parties.workspaceId, workspaceId), eq(parties.id, inv.partyId)))
    .limit(1);

  const fxSnap = await getWorkspaceFxRates(workspaceId);
  const currencyCode: CurrencyCode = isSupportedCurrency(inv.currencyCode)
    ? inv.currencyCode
    : isSupportedCurrency(ws.currency)
      ? ws.currency
      : 'USD';

  const lockedRate = inv.fxRateMicros ? microsToRate(inv.fxRateMicros) : null;
  const fxRate =
    lockedRate && lockedRate > 0 ? lockedRate : (fxSnap.rates[currencyCode] ?? 1);
  // If IRT is converted to IRR (ISO 4217), 1 IRT = 10 IRR
  const isoMultiplier = currencyCode === 'IRT' ? 10 : 1;
  const convertCents = (cents: number) =>
    roundMoney((cents / 100) * fxRate * isoMultiplier);

  const rawLines: Array<{ description: string; quantity: number; unitCents: number }> =
    [];

  if (inv.quoteId) {
    const [qt] = await db
      .select()
      .from(financeQuotes)
      .where(
        and(
          eq(financeQuotes.workspaceId, workspaceId),
          eq(financeQuotes.id, inv.quoteId),
        ),
      )
      .limit(1);
    if (qt && Array.isArray(qt.lines)) {
      for (const line of qt.lines) {
        rawLines.push({
          description: line.description || `Invoice ${inv.number} item`,
          quantity: Math.max(1, line.quantity),
          unitCents: line.unitPriceCents,
        });
      }
    }
  } else if (inv.orderId) {
    const [ord] = await db
      .select()
      .from(salesOrders)
      .where(
        and(
          eq(salesOrders.workspaceId, workspaceId),
          eq(salesOrders.id, inv.orderId),
        ),
      )
      .limit(1);
    if (ord && Array.isArray(ord.lines)) {
      const catalogRows = await db
        .select({
          id: catalogItems.id,
          nameEn: catalogItems.nameEn,
          nameFa: catalogItems.nameFa,
        })
        .from(catalogItems)
        .where(eq(catalogItems.workspaceId, workspaceId));
      const catalogMap = new Map(catalogRows.map((c) => [c.id, c]));
      for (const line of ord.lines) {
        const cat = line.itemId ? catalogMap.get(line.itemId) : undefined;
        rawLines.push({
          description:
            cat?.nameEn ||
            cat?.nameFa ||
            line.description ||
            (line.itemId ? `Item ${line.itemId}` : 'Custom item'),
          quantity: Math.max(1, line.quantity),
          unitCents: line.unitPriceCents,
        });
      }
    }
  } else if (Array.isArray(inv.lines) && inv.lines.length > 0) {
    for (const line of inv.lines) {
      rawLines.push({
        description: line.description || 'Custom item',
        quantity: Math.max(1, line.quantity),
        unitCents: line.unitPriceCents,
      });
    }
  }

  if (rawLines.length === 0) {
    rawLines.push({
      description: `Goods & Services — Invoice ${inv.number}`,
      quantity: 1,
      unitCents: inv.subtotalCents,
    });
  }

  const lines: EInvoiceLine[] = rawLines.map((l, idx) => {
    const unitPriceCurrency = convertCents(l.unitCents);
    const lineTotalCurrency = roundMoney(unitPriceCurrency * l.quantity);
    return {
      id: String(idx + 1),
      description: l.description,
      quantity: l.quantity,
      unitPriceCurrency,
      lineTotalCurrency,
    };
  });

  const subtotalAmount = convertCents(inv.subtotalCents);
  const taxAmount = convertCents(inv.taxCents);
  const totalAmount = convertCents(inv.totalCents);
  const effectivePaidCents =
    inv.status === 'paid' && inv.paidCents === 0 ? inv.totalCents : inv.paidCents;
  const paidAmount = convertCents(effectivePaidCents);
  const payableAmount = Math.max(0, roundMoney(totalAmount - paidAmount));

  const treatment: InvoiceTaxTreatment = isInvoiceTaxTreatment(inv.taxTreatment)
    ? inv.taxTreatment
    : 'standard';
  const taxExemptNote = getTaxTreatmentLegalNote(
    treatment,
    inv.taxExemptNote ?? undefined,
    'en',
  );

  const issuedAt = inv.issuedAt instanceof Date ? inv.issuedAt : new Date(inv.issuedAt);
  const paymentTermsDays =
    typeof ws.defaultPaymentTermsDays === 'number' && ws.defaultPaymentTermsDays >= 0
      ? ws.defaultPaymentTermsDays
      : 15;
  const dueAt = inv.dueDate
    ? inv.dueDate instanceof Date
      ? inv.dueDate
      : new Date(inv.dueDate)
    : new Date(issuedAt.getTime() + paymentTermsDays * 86400_000);

  return {
    invoiceId: inv.id,
    invoiceNumber: inv.number,
    invoiceUuid: deterministicUuid(`${workspaceId}:${inv.id}:${inv.number}`),
    issueDateIso: toIsoDate(issuedAt),
    issueTimestampIso: toIsoTimestampZ(issuedAt),
    dueDateIso: toIsoDate(dueAt),
    currencyCode,
    isoCurrencyCode: toIso4217(currencyCode),
    fxRate,
    taxRatePercent: roundMoney(inv.taxRateBps / 100),
    taxTreatment: treatment,
    taxExemptNote,
    subtotalAmount,
    taxAmount,
    totalAmount,
    paidAmount,
    payableAmount,
    supplier: {
      legalName: ws.businessLegalName?.trim() || ws.nameEn || ws.nameFa,
      taxId: ws.businessTaxId?.trim() || '',
      countryCode: (ws.countryCode || 'US').trim().toUpperCase(),
      address: ws.businessAddress?.trim() || '',
      email: ws.businessEmail?.trim() || '',
      phone: ws.businessPhone?.trim() || '',
      paymentNote: ws.invoiceFooterNote?.trim() || '',
    },
    customer: {
      name: party?.nameEn || party?.nameFa || 'Customer',
      taxId: (inv.customerTaxId || party?.taxId || '').trim(),
      countryCode: (
        inv.customerCountryCode ||
        party?.taxCountryCode ||
        ws.countryCode ||
        'US'
      )
        .trim()
        .toUpperCase(),
      city: party?.cityEn || party?.cityFa || '',
      email: party?.email && party.email !== '—' ? party.email : '',
      phone: party?.phone && party.phone !== '—' ? party.phone : '',
    },
    lines,
  };
}

/**
 * Peppol BIS Billing 3.0 (EN 16931 / UBL 2.1 XML) Exporter
 */
export function generatePeppolUblXml(ctx: EInvoiceContext): string {
  const taxCat = mapTaxCategory(ctx.taxTreatment, ctx.taxRatePercent);
  const cur = escapeXml(ctx.isoCurrencyCode);

  const linesXml = ctx.lines
    .map(
      (line) => `  <cac:InvoiceLine>
    <cbc:ID>${escapeXml(line.id)}</cbc:ID>
    <cbc:InvoicedQuantity unitCode="EA">${line.quantity}</cbc:InvoicedQuantity>
    <cbc:LineExtensionAmount currencyID="${cur}">${fmtAmount(line.lineTotalCurrency)}</cbc:LineExtensionAmount>
    <cac:Item>
      <cbc:Name>${escapeXml(line.description)}</cbc:Name>
      <cac:ClassifiedTaxCategory>
        <cbc:ID>${taxCat.id}</cbc:ID>
        <cbc:Percent>${ctx.taxRatePercent.toFixed(2)}</cbc:Percent>
        <cac:TaxScheme>
          <cbc:ID>VAT</cbc:ID>
        </cac:TaxScheme>
      </cac:ClassifiedTaxCategory>
    </cac:Item>
    <cac:Price>
      <cbc:PriceAmount currencyID="${cur}">${fmtAmount(line.unitPriceCurrency)}</cbc:PriceAmount>
    </cac:Price>
  </cac:InvoiceLine>`,
    )
    .join('\n');

  const noteXml = ctx.taxExemptNote
    ? `\n  <cbc:Note>${escapeXml(ctx.taxExemptNote)}</cbc:Note>`
    : '';

  const exemptionXml =
    taxCat.exemptionCode && ctx.taxExemptNote
      ? `\n        <cbc:TaxExemptionReasonCode>${taxCat.exemptionCode}</cbc:TaxExemptionReasonCode>\n        <cbc:TaxExemptionReason>${escapeXml(ctx.taxExemptNote)}</cbc:TaxExemptionReason>`
      : '';

  const supplierTaxSchemeXml = ctx.supplier.taxId
    ? `\n      <cac:PartyTaxScheme>\n        <cbc:CompanyID>${escapeXml(ctx.supplier.taxId)}</cbc:CompanyID>\n        <cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme>\n      </cac:PartyTaxScheme>`
    : '';

  const customerTaxSchemeXml = ctx.customer.taxId
    ? `\n      <cac:PartyTaxScheme>\n        <cbc:CompanyID>${escapeXml(ctx.customer.taxId)}</cbc:CompanyID>\n        <cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme>\n      </cac:PartyTaxScheme>`
    : '';

  const paymentNoteXml = ctx.supplier.paymentNote
    ? `\n    <cbc:PaymentID>${escapeXml(ctx.invoiceNumber)}</cbc:PaymentID>\n    <cac:PayeeFinancialAccount>\n      <cbc:ID>${escapeXml(ctx.supplier.paymentNote.slice(0, 120))}</cbc:ID>\n    </cac:PayeeFinancialAccount>`
    : `\n    <cbc:PaymentID>${escapeXml(ctx.invoiceNumber)}</cbc:PaymentID>`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"
         xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
         xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:CustomizationID>urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0</cbc:CustomizationID>
  <cbc:ProfileID>urn:fdc:peppol.eu:2017:poacc:billing:01:1.0</cbc:ProfileID>
  <cbc:ID>${escapeXml(ctx.invoiceNumber)}</cbc:ID>
  <cbc:IssueDate>${escapeXml(ctx.issueDateIso)}</cbc:IssueDate>
  <cbc:DueDate>${escapeXml(ctx.dueDateIso)}</cbc:DueDate>
  <cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode>${noteXml}
  <cbc:DocumentCurrencyCode>${cur}</cbc:DocumentCurrencyCode>
  <cac:AccountingSupplierParty>
    <cac:Party>
      <cac:PartyName>
        <cbc:Name>${escapeXml(ctx.supplier.legalName)}</cbc:Name>
      </cac:PartyName>
      <cac:PostalAddress>
        <cbc:StreetName>${escapeXml(ctx.supplier.address || ctx.supplier.legalName)}</cbc:StreetName>
        <cac:Country>
          <cbc:IdentificationCode>${escapeXml(ctx.supplier.countryCode)}</cbc:IdentificationCode>
        </cac:Country>
      </cac:PostalAddress>${supplierTaxSchemeXml}
      <cac:PartyLegalEntity>
        <cbc:RegistrationName>${escapeXml(ctx.supplier.legalName)}</cbc:RegistrationName>
      </cac:PartyLegalEntity>${
        ctx.supplier.email || ctx.supplier.phone
          ? `\n      <cac:Contact>${ctx.supplier.phone ? `\n        <cbc:Telephone>${escapeXml(ctx.supplier.phone)}</cbc:Telephone>` : ''}${ctx.supplier.email ? `\n        <cbc:ElectronicMail>${escapeXml(ctx.supplier.email)}</cbc:ElectronicMail>` : ''}\n      </cac:Contact>`
          : ''
      }
    </cac:Party>
  </cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty>
    <cac:Party>
      <cac:PartyName>
        <cbc:Name>${escapeXml(ctx.customer.name)}</cbc:Name>
      </cac:PartyName>
      <cac:PostalAddress>
        <cbc:CityName>${escapeXml(ctx.customer.city || '—')}</cbc:CityName>
        <cac:Country>
          <cbc:IdentificationCode>${escapeXml(ctx.customer.countryCode)}</cbc:IdentificationCode>
        </cac:Country>
      </cac:PostalAddress>${customerTaxSchemeXml}
      <cac:PartyLegalEntity>
        <cbc:RegistrationName>${escapeXml(ctx.customer.name)}</cbc:RegistrationName>
      </cac:PartyLegalEntity>${
        ctx.customer.email || ctx.customer.phone
          ? `\n      <cac:Contact>${ctx.customer.phone ? `\n        <cbc:Telephone>${escapeXml(ctx.customer.phone)}</cbc:Telephone>` : ''}${ctx.customer.email ? `\n        <cbc:ElectronicMail>${escapeXml(ctx.customer.email)}</cbc:ElectronicMail>` : ''}\n      </cac:Contact>`
          : ''
      }
    </cac:Party>
  </cac:AccountingCustomerParty>
  <cac:PaymentMeans>
    <cbc:PaymentMeansCode>30</cbc:PaymentMeansCode>${paymentNoteXml}
  </cac:PaymentMeans>
  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="${cur}">${fmtAmount(ctx.taxAmount)}</cbc:TaxAmount>
    <cac:TaxSubtotal>
      <cbc:TaxableAmount currencyID="${cur}">${fmtAmount(ctx.subtotalAmount)}</cbc:TaxableAmount>
      <cbc:TaxAmount currencyID="${cur}">${fmtAmount(ctx.taxAmount)}</cbc:TaxAmount>
      <cac:TaxCategory>
        <cbc:ID>${taxCat.id}</cbc:ID>
        <cbc:Percent>${ctx.taxRatePercent.toFixed(2)}</cbc:Percent>${exemptionXml}
        <cac:TaxScheme>
          <cbc:ID>VAT</cbc:ID>
        </cac:TaxScheme>
      </cac:TaxCategory>
    </cac:TaxSubtotal>
  </cac:TaxTotal>
  <cac:LegalMonetaryTotal>
    <cbc:LineExtensionAmount currencyID="${cur}">${fmtAmount(ctx.subtotalAmount)}</cbc:LineExtensionAmount>
    <cbc:TaxExclusiveAmount currencyID="${cur}">${fmtAmount(ctx.subtotalAmount)}</cbc:TaxExclusiveAmount>
    <cbc:TaxInclusiveAmount currencyID="${cur}">${fmtAmount(ctx.totalAmount)}</cbc:TaxInclusiveAmount>
    <cbc:PrepaidAmount currencyID="${cur}">${fmtAmount(ctx.paidAmount)}</cbc:PrepaidAmount>
    <cbc:PayableAmount currencyID="${cur}">${fmtAmount(ctx.payableAmount)}</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>
${linesXml}
</Invoice>
`;
}

function encodeTlvField(tag: number, value: string): Buffer {
  // ZATCA TLV uses 1-byte tag + 1-byte length (max 255 UTF-8 bytes)
  let valueBuf = Buffer.from(value, 'utf8');
  if (valueBuf.length > 255) {
    valueBuf = valueBuf.subarray(0, 255);
  }
  return Buffer.concat([Buffer.from([tag, valueBuf.length]), valueBuf]);
}

/**
 * ZATCA Phase 1/2 Tag-Length-Value (Tags 1–5) Base64 QR Payload
 */
export function encodeZatcaTlvBase64(fields: {
  sellerName: string;
  vatNumber: string;
  timestampIso: string;
  totalWithVat: string;
  vatTotal: string;
}): string {
  const buf = Buffer.concat([
    encodeTlvField(1, fields.sellerName),
    encodeTlvField(2, fields.vatNumber),
    encodeTlvField(3, fields.timestampIso),
    encodeTlvField(4, fields.totalWithVat),
    encodeTlvField(5, fields.vatTotal),
  ]);
  return buf.toString('base64');
}

export interface ZatcaEInvoicePayload {
  tlvBase64: string;
  xml: string;
  fields: {
    invoiceNumber: string;
    invoiceUuid: string;
    sellerName: string;
    vatNumber: string;
    timestampIso: string;
    totalWithVat: string;
    vatTotal: string;
    currencyCode: string;
  };
}

export function generateZatcaEInvoice(ctx: EInvoiceContext): ZatcaEInvoicePayload {
  const fields = {
    invoiceNumber: ctx.invoiceNumber,
    invoiceUuid: ctx.invoiceUuid,
    sellerName: ctx.supplier.legalName,
    vatNumber: ctx.supplier.taxId || '300000000000003',
    timestampIso: ctx.issueTimestampIso,
    totalWithVat: fmtAmount(ctx.totalAmount),
    vatTotal: fmtAmount(ctx.taxAmount),
    currencyCode: ctx.isoCurrencyCode,
  };
  const tlvBase64 = encodeZatcaTlvBase64(fields);
  const taxCat = mapTaxCategory(ctx.taxTreatment, ctx.taxRatePercent);
  const cur = escapeXml(ctx.isoCurrencyCode);

  const linesXml = ctx.lines
    .map((line) => {
      const lineTax = roundMoney((line.lineTotalCurrency * ctx.taxRatePercent) / 100);
      const lineWithTax = roundMoney(line.lineTotalCurrency + lineTax);
      return `  <cac:InvoiceLine>
    <cbc:ID>${escapeXml(line.id)}</cbc:ID>
    <cbc:InvoicedQuantity unitCode="PCE">${line.quantity}</cbc:InvoicedQuantity>
    <cbc:LineExtensionAmount currencyID="${cur}">${fmtAmount(line.lineTotalCurrency)}</cbc:LineExtensionAmount>
    <cac:TaxTotal>
      <cbc:TaxAmount currencyID="${cur}">${fmtAmount(lineTax)}</cbc:TaxAmount>
      <cbc:RoundingAmount currencyID="${cur}">${fmtAmount(lineWithTax)}</cbc:RoundingAmount>
    </cac:TaxTotal>
    <cac:Item>
      <cbc:Name>${escapeXml(line.description)}</cbc:Name>
      <cac:ClassifiedTaxCategory>
        <cbc:ID>${taxCat.id}</cbc:ID>
        <cbc:Percent>${ctx.taxRatePercent.toFixed(2)}</cbc:Percent>
        <cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme>
      </cac:ClassifiedTaxCategory>
    </cac:Item>
    <cac:Price>
      <cbc:PriceAmount currencyID="${cur}">${fmtAmount(line.unitPriceCurrency)}</cbc:PriceAmount>
    </cac:Price>
  </cac:InvoiceLine>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"
         xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
         xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:ProfileID>reporting:1.0</cbc:ProfileID>
  <cbc:ID>${escapeXml(ctx.invoiceNumber)}</cbc:ID>
  <cbc:UUID>${escapeXml(ctx.invoiceUuid)}</cbc:UUID>
  <cbc:IssueDate>${escapeXml(ctx.issueDateIso)}</cbc:IssueDate>
  <cbc:IssueTime>${escapeXml(ctx.issueTimestampIso.slice(11, 19))}</cbc:IssueTime>
  <cbc:InvoiceTypeCode name="0100000">388</cbc:InvoiceTypeCode>
  <cbc:DocumentCurrencyCode>${cur}</cbc:DocumentCurrencyCode>
  <cbc:TaxCurrencyCode>${cur}</cbc:TaxCurrencyCode>
  <cac:AdditionalDocumentReference>
    <cbc:ID>QR</cbc:ID>
    <cac:Attachment>
      <cbc:EmbeddedDocumentBinaryObject mimeCode="text/plain">${escapeXml(tlvBase64)}</cbc:EmbeddedDocumentBinaryObject>
    </cac:Attachment>
  </cac:AdditionalDocumentReference>
  <cac:AccountingSupplierParty>
    <cac:Party>
      <cac:PartyTaxScheme>
        <cbc:CompanyID>${escapeXml(fields.vatNumber)}</cbc:CompanyID>
        <cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme>
      </cac:PartyTaxScheme>
      <cac:PartyLegalEntity>
        <cbc:RegistrationName>${escapeXml(ctx.supplier.legalName)}</cbc:RegistrationName>
      </cac:PartyLegalEntity>
    </cac:Party>
  </cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty>
    <cac:Party>${
      ctx.customer.taxId
        ? `\n      <cac:PartyTaxScheme>\n        <cbc:CompanyID>${escapeXml(ctx.customer.taxId)}</cbc:CompanyID>\n        <cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme>\n      </cac:PartyTaxScheme>`
        : ''
    }
      <cac:PartyLegalEntity>
        <cbc:RegistrationName>${escapeXml(ctx.customer.name)}</cbc:RegistrationName>
      </cac:PartyLegalEntity>
    </cac:Party>
  </cac:AccountingCustomerParty>
  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="${cur}">${fmtAmount(ctx.taxAmount)}</cbc:TaxAmount>
    <cac:TaxSubtotal>
      <cbc:TaxableAmount currencyID="${cur}">${fmtAmount(ctx.subtotalAmount)}</cbc:TaxableAmount>
      <cbc:TaxAmount currencyID="${cur}">${fmtAmount(ctx.taxAmount)}</cbc:TaxAmount>
      <cac:TaxCategory>
        <cbc:ID>${taxCat.id}</cbc:ID>
        <cbc:Percent>${ctx.taxRatePercent.toFixed(2)}</cbc:Percent>
        <cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme>
      </cac:TaxCategory>
    </cac:TaxSubtotal>
  </cac:TaxTotal>
  <cac:LegalMonetaryTotal>
    <cbc:LineExtensionAmount currencyID="${cur}">${fmtAmount(ctx.subtotalAmount)}</cbc:LineExtensionAmount>
    <cbc:TaxExclusiveAmount currencyID="${cur}">${fmtAmount(ctx.subtotalAmount)}</cbc:TaxExclusiveAmount>
    <cbc:TaxInclusiveAmount currencyID="${cur}">${fmtAmount(ctx.totalAmount)}</cbc:TaxInclusiveAmount>
    <cbc:PrepaidAmount currencyID="${cur}">${fmtAmount(ctx.paidAmount)}</cbc:PrepaidAmount>
    <cbc:PayableAmount currencyID="${cur}">${fmtAmount(ctx.payableAmount)}</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>
${linesXml}
</Invoice>
`;

  return { tlvBase64, xml, fields };
}
