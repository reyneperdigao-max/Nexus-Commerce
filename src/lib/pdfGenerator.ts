import { jsPDF } from 'jspdf';
import { Sale, Settings, Installment } from '../types';
import { formatLocalDateBR, extractDueDay } from './dateUtils';
import { ResolvedClosingSummary } from './closingUtils';

const money = (val: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0);

/**
 * Returns the human seller's name (system user / operator) for contracts,
 * avoiding accidental fallback to the company name (Nexus Commerce).
 */
export function getSystemSellerName(settings?: Settings, sale?: Sale): string {
  const saleSeller = sale?.sellerName?.trim();
  if (saleSeller && saleSeller.toLowerCase() !== 'nexus commerce') {
    return saleSeller.toUpperCase();
  }

  const rawUser = settings?.userName?.trim();
  if (rawUser && rawUser.toLowerCase() !== 'nexus commerce' && rawUser.toLowerCase() !== 'gestão comercial' && rawUser.toLowerCase() !== 'empresa' && rawUser.toLowerCase() !== 'gestão de vendas') {
    return rawUser.toUpperCase();
  }

  const opName = (settings?.currentOperator === 'operator2' ? settings?.op2Name : settings?.op1Name)?.trim();
  if (opName && opName.toLowerCase() !== 'nexus commerce') {
    return opName.toUpperCase();
  }

  if (rawUser) return rawUser.toUpperCase();
  return 'EDIEIK BRENO';
}

export const isSaleReceiptType = (sale?: Sale | null): boolean =>
  sale?.saleType === 'pix' || sale?.saleType === 'credit_card';

/**
 * Builds a vector-sharp 1-page A4 Recibo de Venda PDF (sem cláusulas contratuais) para Pix / Cartão de Crédito
 */
export function createSaleReceiptPDFDoc(sale: Sale, settings: Settings): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const companyName = (settings.companyName || 'NEXUS COMMERCE').toUpperCase();
  const sellerName = getSystemSellerName(settings, sale);
  const dateFormatted = formatLocalDateBR(sale.date || sale.createdAt || new Date());
  const cleanId = (sale.id || '').substring(0, 8).toUpperCase();
  const isPix = sale.saleType === 'pix';
  const cardCount = sale.cardInstallments || sale.installmentsCount || 1;
  const cardDown = Math.max(0, Number(sale.downPayment) || 0);
  const hasCardDownPayment =
    sale.saleType === 'credit_card' &&
    cardDown > 0 &&
    (sale.cardFinancedAmount !== undefined || cardDown < sale.total);
  const cardFinancedAmount = hasCardDownPayment
    ? sale.cardFinancedAmount !== undefined
      ? Math.max(0, Number(sale.cardFinancedAmount))
      : Math.max(0, Number((sale.total - cardDown).toFixed(2)))
    : sale.total;
  const cardInstVal =
    sale.cardInstallmentValue !== undefined
      ? Number(sale.cardInstallmentValue)
      : cardFinancedAmount / Math.max(1, cardCount);
  const cardDownMethod = sale.cardDownPaymentMethod || 'Pix';
  const deviceBasePrice = sale.deviceBasePrice ?? sale.total;
  const warrantyLabel = (sale.warrantyText || '90 dias').trim() || '90 dias';
  const contractRg = (sale.clientRg || '').trim();
  const contractImei = (sale.productImei || '').trim();

  const left = 14;
  const right = 196;
  const width = 182;
  let y = 16;

  // 1. Cabeçalho Institucional com Logo NC
  const logoCx = left + 7.2;
  const logoCy = 20.3;
  const drawHexagon = (radius: number) => {
    for (let i = 0; i < 6; i++) {
      const rad = ((-90 + i * 60) * Math.PI) / 180;
      const px = logoCx + radius * Math.cos(rad);
      const py = logoCy + radius * Math.sin(rad);
      if (i === 0) doc.moveTo(px, py);
      else doc.lineTo(px, py);
    }
    doc.close();
  };

  doc.setFillColor(9, 11, 14);
  doc.setDrawColor(82, 82, 91);
  doc.setLineWidth(1.05);
  drawHexagon(7.3);
  doc.fillStroke();

  doc.setDrawColor(212, 212, 216);
  doc.setLineWidth(0.45);
  drawHexagon(6.6);
  doc.stroke();

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(244, 244, 245);
  doc.text('NC', logoCx, logoCy + 1.35, { align: 'center' });

  const headerTextLeft = left + 17.2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(24, 24, 27);
  doc.text(companyName, headerTextLeft, y);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(`Nº: RV-${cleanId}`, right, y, { align: 'right' });

  y += 6.5;
  doc.setFontSize(16.5);
  doc.setTextColor(15, 23, 42);
  doc.text('RECIBO DE VENDA', headerTextLeft, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`Emissão: ${dateFormatted}`, right, y, { align: 'right' });

  y += 5;
  doc.setFontSize(8.8);
  doc.text('Comprovante Comercial de Aquisição, Pagamento e Garantia', headerTextLeft, y);

  y += 4;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.7);
  doc.line(left, y, right, y);

  // 2. Quadro-Resumo Box
  y += 5;
  const boxTop = y;
  const fullAddress = (sale.clientAddress || 'Conforme cadastro no sistema').trim() || 'Conforme cadastro no sistema';
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.6);
  const addrMaxWidth = right - 3 - (left + 128);
  const addrLines = doc.splitTextToSize(fullAddress, addrMaxWidth) as string[];
  const addrLineHeight = 3.8;
  const extraAddrHeight = Math.max(0, addrLines.length - 1) * addrLineHeight;

  const productRaw = (sale.productName || 'PRODUTO REGISTRADO').toUpperCase();
  const prodMaxWidth = contractImei ? left + 102 - (left + 30) : right - 4 - (left + 30);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  const prodLines = doc.splitTextToSize(productRaw, prodMaxWidth) as string[];
  const extraProdHeight = Math.max(0, prodLines.length - 1) * 4;

  const extraCardDownHeight = hasCardDownPayment ? 7.8 : 0;
  const boxHeight = 64 + extraAddrHeight + extraProdHeight + extraCardDownHeight;

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.roundedRect(left, boxTop, width, boxHeight, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('QUADRO-RESUMO DA TRANSAÇÃO', left + 4, y + 6);

  const badgeText = isPix ? 'PIX / À VISTA' : `CARTÃO DE CRÉDITO (${cardCount}X)`;
  doc.setFontSize(8.8);
  doc.setTextColor(39, 39, 42);
  doc.text(badgeText, right - 4, y + 6, { align: 'right' });

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.25);
  doc.line(left + 3, y + 9.5, right - 3, y + 9.5);

  y += 16;
  doc.setFontSize(9.2);

  // Row 1: Comprador e CPF/RG
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(100, 116, 139);
  doc.text('Comprador(a):', left + 4, y);
  doc.setTextColor(15, 23, 42);
  doc.text((sale.client || 'CLIENTE').toUpperCase().substring(0, 38), left + 30, y);

  doc.setTextColor(100, 116, 139);
  doc.text(contractRg ? 'CPF / RG:' : 'CPF / Doc:', left + 106, y);
  doc.setTextColor(15, 23, 42);
  const cpfRgText = contractRg
    ? `${sale.clientCpf || 'N/A'} • RG: ${contractRg}`.substring(0, 38)
    : sale.clientCpf || 'Registrado em Sistema';
  if (contractRg && cpfRgText.length > 26) {
    doc.setFontSize(8.2);
  }
  doc.text(cpfRgText, left + 128, y);
  doc.setFontSize(9.2);

  // Row 2: Telefone e Endereço completo
  y += 7.8;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(100, 116, 139);
  doc.text('Telefone:', left + 4, y);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(sale.clientPhone || 'N/A', left + 30, y);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(100, 116, 139);
  doc.text('Endereço:', left + 106, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.6);
  doc.setTextColor(15, 23, 42);
  doc.text(addrLines, left + 128, y);
  doc.setFontSize(9.2);

  // Row 3: Produto e IMEI/Série
  y += 7.8 + extraAddrHeight;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(100, 116, 139);
  doc.text('Produto / Bem:', left + 4, y);
  doc.setTextColor(15, 23, 42);
  doc.text(prodLines, left + 30, y);

  if (contractImei) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(100, 116, 139);
    doc.text('IMEI / Série:', left + 106, y);
    doc.setFont('courier', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(contractImei.substring(0, 32), left + 128, y);
  }

  // Row 4: Garantia e Forma de Pagamento
  y += 7.8 + extraProdHeight;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(100, 116, 139);
  doc.text('Garantia:', left + 4, y);
  doc.setTextColor(15, 23, 42);
  doc.text(warrantyLabel.substring(0, 42), left + 30, y);

  doc.setTextColor(100, 116, 139);
  doc.text('Forma Pagto:', left + 106, y);
  doc.setTextColor(15, 23, 42);
  doc.text(
    isPix
      ? 'Pix / À Vista (Confirmado)'
      : hasCardDownPayment
        ? `Entrada (${cardDownMethod}) + Cartão (${cardCount}x)`
        : `Cartão ${cardCount}x de ${money(cardInstVal)}`,
    left + 128,
    y
  );

  // Row 5: Valores
  y += 7.8;
  if (isPix) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(100, 116, 139);
    doc.text('Valor Pago:', left + 4, y);
    doc.setFontSize(10.5);
    doc.setTextColor(21, 128, 61);
    doc.text(money(sale.total), left + 30, y);

    doc.setFontSize(9.2);
    doc.setTextColor(100, 116, 139);
    doc.text('Situação:', left + 106, y);
    doc.setTextColor(21, 128, 61);
    doc.text('Quitado à Vista', left + 128, y);
  } else if (hasCardDownPayment) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(100, 116, 139);
    doc.text('Valor Aparelho:', left + 4, y);
    doc.setTextColor(15, 23, 42);
    doc.text(money(deviceBasePrice), left + 30, y);

    doc.setTextColor(100, 116, 139);
    doc.text(`Entrada (${cardDownMethod}):`, left + 106, y);
    doc.setTextColor(21, 128, 61);
    doc.text(money(cardDown), left + 134, y);

    y += 7.8;
    doc.setTextColor(100, 116, 139);
    doc.text('Parc. Cartão:', left + 4, y);
    doc.setTextColor(15, 23, 42);
    doc.text(`${money(cardFinancedAmount)} (${cardCount}x de ${money(cardInstVal)})`, left + 30, y);

    doc.setTextColor(100, 116, 139);
    doc.text('Valor Total:', left + 106, y);
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(money(sale.total), left + 128, y);
    doc.setFontSize(9.2);
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(100, 116, 139);
    doc.text('Valor Aparelho:', left + 4, y);
    doc.setTextColor(15, 23, 42);
    doc.text(money(deviceBasePrice), left + 30, y);

    doc.setTextColor(100, 116, 139);
    doc.text('Total Cobrado:', left + 106, y);
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(money(sale.total), left + 128, y);
    doc.setFontSize(9.2);
  }

  // 3. Declaração de Quitação e Garantia (sem cláusulas contratuais)
  y = boxTop + boxHeight + 10;
  const receiptBody = isPix
    ? `Confirmamos o recebimento integral do valor de ${money(sale.total)} via Pix / À Vista referente à venda do aparelho ${productRaw}${contractImei ? ` (IMEI/Série: ${contractImei})` : ''}, entregue ao comprador em plenas condições de funcionamento, com garantia de ${warrantyLabel}.`
    : hasCardDownPayment
      ? `Confirmamos a operação comercial referente à venda do aparelho ${productRaw}${contractImei ? ` (IMEI/Série: ${contractImei})` : ''}, no valor de ${money(deviceBasePrice)}, com entrada de ${money(cardDown)} via ${cardDownMethod} e saldo parcelado no Cartão de Crédito de ${money(cardFinancedAmount)} em ${cardCount}x de ${money(cardInstVal)} (valor total de ${money(sale.total)}), entregue ao comprador em plenas condições de funcionamento, com garantia de ${warrantyLabel}.`
      : `Confirmamos a operação comercial via Cartão de Crédito em ${cardCount}x de ${money(cardInstVal)} (total cobrado de ${money(sale.total)}) referente à venda do aparelho ${productRaw}${contractImei ? ` (IMEI/Série: ${contractImei})` : ''}, entregue ao comprador em plenas condições de funcionamento, com garantia de ${warrantyLabel}.`;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const receiptLines = doc.splitTextToSize(receiptBody, width - 10) as string[];
  const declBoxHeight = Math.max(30, 18 + receiptLines.length * 4);

  doc.setFillColor(244, 244, 245);
  doc.setDrawColor(212, 212, 216);
  doc.setLineWidth(0.35);
  doc.roundedRect(left, y, width, declBoxHeight, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text('DECLARAÇÃO DE RECEBIMENTO, QUITAÇÃO E GARANTIA', left + 5, y + 7);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(receiptLines, left + 5, y + 13.5);

  // 4. Assinaturas
  const footerY = 284;
  y = Math.max(y + 52, 185);
  if (y > footerY - 26) y = footerY - 26;

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Documento emitido para comprovação de aquisição, pagamento e garantia.', 105, y, { align: 'center' });

  y += 18;
  doc.setDrawColor(51, 65, 85);
  doc.setLineWidth(0.6);
  doc.line(left + 6, y, left + 82, y);
  doc.line(left + 100, y, left + 176, y);

  y += 4.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(sellerName.substring(0, 36), left + 44, y, { align: 'center' });
  doc.text((sale.client || 'CLIENTE').toUpperCase().substring(0, 36), left + 138, y, { align: 'center' });

  y += 3.8;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(100, 116, 139);
  doc.text('VENDEDOR(A) / EMISSOR', left + 44, y, { align: 'center' });
  doc.text(contractRg ? `COMPRADOR(A) • RG: ${contractRg}`.substring(0, 38) : 'COMPRADOR(A)', left + 138, y, { align: 'center' });

  // 5. Rodapé
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.line(left, footerY - 2, right, footerY - 2);
  doc.setFont('courier', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(148, 163, 184);
  doc.text(`AUTENTICAÇÃO: ${(sale.id || '').toUpperCase()} • RECIBO DE VENDA`, left, footerY + 4.5);
  doc.text(`VIA ORIGINAL • EMISSÃO: ${dateFormatted}`, right, footerY + 4.5, { align: 'right' });

  return doc;
}

/**
 * Builds a vector-sharp 1-page A4 Contract PDF using jsPDF (fast, non-freezing, 0ms lag, utilizes 100% of single A4 page)
 */
export function createContractPDFDoc(
  sale: Sale,
  settings: Settings,
  installments?: Installment[]
): jsPDF {
  if (isSaleReceiptType(sale)) {
    return createSaleReceiptPDFDoc(sale, settings);
  }
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const companyName = (settings.companyName || 'NEXUS COMMERCE').toUpperCase();
  const sellerName = getSystemSellerName(settings, sale);
  const dateFormatted = formatLocalDateBR(sale.date || sale.createdAt || new Date());
  const cleanId = (sale.id || '').substring(0, 8).toUpperCase();
  
  let dueDay = '—';
  if (installments && installments.length > 0) {
    const matchingInst = installments.find(i => i.saleId === sale.id);
    if (matchingInst?.dueDate) {
      dueDay = extractDueDay(matchingInst.dueDate);
    }
  }
  if (dueDay === '—' && sale.date) {
    dueDay = extractDueDay(sale.date);
  }

  const downPayment = sale.downPayment || 0;
  const installmentsCount = sale.installmentsCount || 1;
  const installmentVal = sale.installmentValue || 0;
  const isInterest = !!sale.isInterestOnly;
  const interestRate = sale.interestRate || 0;

  const left = 14;
  const right = 196;
  const width = 182;
  let y = 16;

  // 1. Cabeçalho Institucional com Logo NC
  const logoCx = left + 7.2;
  const logoCy = 20.3;
  const drawHexagon = (radius: number) => {
    for (let i = 0; i < 6; i++) {
      const rad = ((-90 + i * 60) * Math.PI) / 180;
      const px = logoCx + radius * Math.cos(rad);
      const py = logoCy + radius * Math.sin(rad);
      if (i === 0) doc.moveTo(px, py);
      else doc.lineTo(px, py);
    }
    doc.close();
  };

  doc.setFillColor(9, 11, 14);
  doc.setDrawColor(82, 82, 91);
  doc.setLineWidth(1.05);
  drawHexagon(7.3);
  doc.fillStroke();

  doc.setDrawColor(212, 212, 216);
  doc.setLineWidth(0.45);
  drawHexagon(6.6);
  doc.stroke();

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(244, 244, 245);
  doc.text('NC', logoCx, logoCy + 1.35, { align: 'center' });

  const headerTextLeft = left + 17.2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(24, 24, 27); // Zinc 900
  doc.text(companyName, headerTextLeft, y);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(`Nº: CT-${cleanId}`, right, y, { align: 'right' });

  y += 6.5;
  doc.setFontSize(16.5);
  doc.setTextColor(15, 23, 42);
  doc.text('CONTRATO DE COMPRA E VENDA', headerTextLeft, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`Emissão: ${dateFormatted}`, right, y, { align: 'right' });

  y += 5;
  doc.setFontSize(8.8);
  doc.text('Instrumento Particular de Compromisso de Venda e Confissão de Dívida', headerTextLeft, y);

  y += 4;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.7);
  doc.line(left, y, right, y);

  // 2. Quadro-Resumo Box
  y += 4.5;
  const boxTop = y;
  const fullAddress = (sale.clientAddress || 'Conforme cadastro no sistema').trim() || 'Conforme cadastro no sistema';
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.6);
  const addrMaxWidth = right - 3 - (left + 128);
  const addrLines = doc.splitTextToSize(fullAddress, addrMaxWidth) as string[];
  const addrLineHeight = 3.8;
  const extraAddrHeight = Math.max(0, addrLines.length - 1) * addrLineHeight;
  const boxHeight = 58 + extraAddrHeight;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.roundedRect(left, boxTop, width, boxHeight, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('QUADRO-RESUMO DA TRANSAÇÃO', left + 4, y + 6);

  const badgeText = isInterest ? `JUROS MENSAIS (${interestRate}% A.M.)` : 'PARCELAMENTO DIRETO';
  doc.setFontSize(8.8);
  if (isInterest) {
    doc.setTextColor(39, 39, 42);
  } else {
    doc.setTextColor(3, 105, 161);
  }
  doc.text(badgeText, right - 4, y + 6, { align: 'right' });

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.25);
  doc.line(left + 3, y + 9.5, right - 3, y + 9.5);

  // Quadro-resumo campos (5 linhas balanceadas e nítidas)
  y += 16;
  doc.setFontSize(9.2);

  // Row 1
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(100, 116, 139);
  doc.text('Comprador(a):', left + 4, y);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text((sale.client || 'CLIENTE').toUpperCase(), left + 30, y);

  const contractRg = (sale.clientRg || '').trim();
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(100, 116, 139);
  doc.text(contractRg ? 'CPF / RG:' : 'CPF / Doc:', left + 106, y);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  const cpfRgText = contractRg
    ? `${sale.clientCpf || 'N/A'} • RG: ${contractRg}`.substring(0, 38)
    : sale.clientCpf || 'Registrado em Sistema';
  if (contractRg && cpfRgText.length > 26) {
    doc.setFontSize(8.2);
  }
  doc.text(cpfRgText, left + 128, y);
  doc.setFontSize(9.2);

  // Row 2
  y += 7.8;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(100, 116, 139);
  doc.text('Telefone:', left + 4, y);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(sale.clientPhone || 'N/A', left + 30, y);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(100, 116, 139);
  doc.text('Endereço:', left + 106, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.6);
  doc.setTextColor(15, 23, 42);
  doc.text(addrLines, left + 128, y);
  doc.setFontSize(9.2);

  // Row 3
  y += 7.8 + extraAddrHeight;
  const contractImei = (sale.productImei || '').trim();
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(100, 116, 139);
  doc.text('Produto / Bem:', left + 4, y);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  const prod = (sale.productName || 'PRODUTO REGISTRADO')
    .toUpperCase()
    .substring(0, contractImei ? 42 : 75);
  doc.text(prod, left + 30, y);

  if (contractImei) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(100, 116, 139);
    doc.text('IMEI:', left + 106, y);
    doc.setFont('courier', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(contractImei.substring(0, 32), left + 128, y);
  }

  // Row 4
  y += 7.8;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(100, 116, 139);
  doc.text('Valor Total:', left + 4, y);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(money(sale.total), left + 30, y);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(100, 116, 139);
  doc.text('Entrada Paga:', left + 106, y);
  doc.setFont('helvetica', 'bold');
  if (downPayment > 0) {
    doc.setTextColor(21, 128, 61);
    doc.text(money(downPayment), left + 128, y);
  } else {
    doc.setTextColor(100, 116, 139);
    doc.text('Sem entrada', left + 128, y);
  }

  // Row 5
  y += 7.8;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(100, 116, 139);
  doc.text('Plano Pagto:', left + 4, y);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  const plan = isInterest 
    ? `${installmentsCount} parcelas de juros de ${money(installmentVal)}` 
    : `${installmentsCount} parcelas de ${money(installmentVal)}`;
  doc.text(plan, left + 30, y);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(100, 116, 139);
  doc.text('Vencimento:', left + 106, y);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`Todo dia ${dueDay} de cada mês`, left + 128, y);

  // 3. Cláusulas Contratuais
  y = boxTop + boxHeight + 6;

  const productUpper = (sale.productName || 'PRODUTO REGISTRADO').toUpperCase();
  const productWithImei = contractImei ? `${productUpper} (IMEI: ${contractImei})` : productUpper;

  const clauses = [
    {
      title: 'CLÁUSULA 1ª – DAS PARTES CONTRATANTES',
      body: `Pelo presente instrumento, de um lado denominada(o) VENDEDOR(A): ${sellerName}; e de outro lado denominada(o) COMPRADOR(A): ${(sale.client || 'CLIENTE').toUpperCase()}, portador(a) do CPF/Doc nº ${sale.clientCpf || 'N/A'}${contractRg ? `, RG nº ${contractRg}` : ''}, telefone ${sale.clientPhone || 'N/A'}${sale.clientAddress ? `, domiciliado(a) em ${sale.clientAddress}` : ''}, firmam o presente compromisso de compra e venda mercantil.`
    },
    {
      title: 'CLÁUSULA 2ª – DO OBJETO E RESERVA DE DOMÍNIO',
      body: `O presente contrato tem por objeto a venda com reserva de domínio (nos termos do art. 521 e seguintes do Código Civil) do bem: ${productWithImei}, entregue em perfeitas condições de uso, conferido e aceito pelo Comprador. A propriedade resolúvel do bem permanece com o VENDEDOR até a liquidação integral de todas as parcelas pactuadas neste instrumento.`
    },
    {
      title: 'CLÁUSULA 3ª – DO PREÇO, CONDIÇÕES E AMORTIZAÇÃO',
      body: `O valor total estipulado é de ${money(sale.total)}, a ser liquidado conforme discriminado no Quadro-Resumo, com vencimento estipulado para todo dia ${dueDay} de cada mês subsequente. Fica assegurado ao Comprador o direito de realizar quitações antecipadas ou amortizações extraordinárias com abatimento proporcional da dívida.`
    },
    {
      title: 'CLÁUSULA 4ª – DA TOLERÂNCIA, ENCARGOS E RESTRIÇÃO POR ATRASO',
      body: 'EVENTUAL ATRASO NA QUITAÇÃO DE PARCELAS ACARRETARÁ MULTA MORATÓRIA DE 2% (DOIS POR CENTO) SOBRE O VALOR VENCIDO, ACRESCIDA DE JUROS DE MORA DE 1% (UM POR CENTO) AO MÊS, CALCULADOS PRO RATA DIE ATÉ A EFETIVA QUITAÇÃO. APÓS 3 (TRÊS) DIAS CORRIDOS DE ATRASO, O VENDEDOR FICA AUTORIZADO A APLICAR RESTRIÇÃO PARCIAL DE FUNCIONALIDADES DO APARELHO, EXIBINDO NA TELA O CONTATO PARA NEGOCIAÇÃO. PERSISTINDO A INADIMPLÊNCIA APÓS 5 (CINCO) DIAS CORRIDOS DE ATRASO, O VENDEDOR FICA AUTORIZADO A REALIZAR O BLOQUEIO TOTAL DO FUNCIONAMENTO DO APARELHO ATÉ A REGULARIZAÇÃO DO DÉBITO. O DESBLOQUEIO SERÁ EFETUADO EM ATÉ 24 (VINTE E QUATRO) HORAS APÓS A CONFIRMAÇÃO DO PAGAMENTO INTEGRAL. Fica expressamente proibida qualquer tentativa de remoção, formatação clandestina ou burla do sistema de segurança do dispositivo pelo comprador, sob pena de vencimento antecipado de todo o saldo devedor e adoção das medidas legais cabíveis.'
    },
    {
      title: 'CLÁUSULA 5ª – DA EFICÁCIA, NOTIFICAÇÕES E CONFISSÃO DE DÍVIDA',
      body: 'As partes reconhecem a plena validade jurídica deste instrumento eletrônico e de seus respectivos comprovantes, constituindo confissão líquida, certa e exigível de dívida nos termos do art. 784, inciso III do Código de Processo Civil Brasileiro. Fica acordado que avisos, notificações e cobranças enviadas por meio do aplicativo de mensagens WhatsApp ao número cadastrado pelo Comprador possuem plena validade jurídica para fins de comunicação formal.'
    },
    {
      title: 'CLÁUSULA 6ª – DO FORO DE ELEIÇÃO',
      body: 'Fica eleito o foro da comarca da sede do Vendedor para dirimir quaisquer dúvidas oriundas deste instrumento.'
    }
  ];

  for (const c of clauses) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.4);
    doc.setTextColor(15, 23, 42);
    doc.text(c.title, left, y);
    y += 3.8;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(51, 65, 85);
    const lines = doc.splitTextToSize(c.body, width);
    doc.text(lines, left, y);
    y += (lines.length * 3.5) + 2.6;
  }

  // 4. Declaração de Aceite & Assinaturas - posicionadas perfeitamente para preencher toda a folha
  const footerY = 284;
  const minSignatureSpace = 34; // texto de aceite + linha + nomes + labels
  
  if (y + minSignatureSpace < footerY - 4) {
    y = footerY - minSignatureSpace - 4;
  } else if (y + minSignatureSpace > footerY - 2) {
    doc.addPage();
    y = 24;
  }

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text('E por estarem justos, acordados e de pleno acordo, firmam o presente compromisso.', 105, y, { align: 'center' });

  // Espaço proporcional e confortável para assinatura
  y += 18;

  const sigImg = sale.signatureImage || sale.signature?.signatureImage;
  const audit = sale.signature;
  const isSigned = !!(sigImg || sale.isSigned || audit?.signed);

  // Linha Vendedor (Lado Inferior Esquerdo - com nome do vendedor ativo)
  doc.setDrawColor(51, 65, 85);
  doc.setLineWidth(0.6);
  doc.line(left + 6, y, left + 82, y);

  // Inserção da imagem da assinatura desenhada pelo comprador
  if (sigImg && typeof sigImg === 'string' && sigImg.startsWith('data:image/')) {
    try {
      doc.addImage(sigImg, 'PNG', left + 115, y - 14, 46, 13);
    } catch (e) {
      console.warn('Erro ao inserir imagem da assinatura no PDF:', e);
    }
  }

  // Linha Comprador (Lado Inferior Direito)
  doc.line(left + 100, y, left + 176, y);

  y += 4.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(sellerName.substring(0, 36), left + 44, y, { align: 'center' });
  doc.text((sale.client || 'CLIENTE').toUpperCase().substring(0, 36), left + 138, y, { align: 'center' });

  y += 3.8;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(100, 116, 139);
  doc.text('VENDEDOR(A)', left + 44, y, { align: 'center' });
  doc.text(contractRg ? `COMPRADOR(A) • RG: ${contractRg}`.substring(0, 38) : 'COMPRADOR(A)', left + 138, y, { align: 'center' });

  if (isSigned) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(21, 128, 61); // green 700
    doc.text('[ ASSINADO DIGITALMENTE ]', left + 138, y + 3.2, { align: 'center' });
  }

  // 5. Rodapé na base exata da folha A4 com Rastro de Auditoria
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.line(left, footerY - 2, right, footerY - 2);

  if (isSigned && (audit?.signatureHash || sale.signatureHash)) {
    const hash = audit?.signatureHash || sale.signatureHash || '';
    const ip = audit?.signerIp || sale.signerIp || 'IP Registrado';
    const signedAt = audit?.signedAtFormatted || (sale.signedAt ? new Date(sale.signedAt).toLocaleString('pt-BR') : dateFormatted);

    doc.setFont('courier', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(51, 65, 85);
    doc.text(`HASH DE AUTENTICAÇÃO (SHA-256): ${hash}`, left, footerY + 1.8);

    doc.setFont('courier', 'normal');
    doc.setFontSize(5.8);
    doc.setTextColor(100, 116, 139);
    doc.text(`IP: ${ip} • DATA/HORA: ${signedAt} • MP 2.200-2/2001 E ART. 784, III CPC`, left, footerY + 5.2);
  } else {
    doc.setFont('courier', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(148, 163, 184);
    doc.text(`AUTENTICAÇÃO: ${(sale.id || '').toUpperCase()} • DOCUMENTO DIGITAL`, left, footerY + 4.5);
    doc.text(`VIA ORIGINAL • EMISSÃO: ${dateFormatted}`, right, footerY + 4.5, { align: 'right' });
  }

  return doc;
}

/**
 * Builds a vector-sharp Receipt PDF using jsPDF
 */
export function createReceiptPDFDoc(
  installment: Installment,
  sale?: Sale,
  settings?: Settings
): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const companyName = (settings?.companyName || settings?.userName || 'GESTÃO DE VENDAS').toUpperCase();
  const transactionDate = installment.paidAt || installment.dueDate || new Date().toISOString();
  const cleanId = (installment.id || '').toUpperCase().substring(0, 12);
  const dateFormatted = formatLocalDateBR(transactionDate);
  const timeFormatted = transactionDate.includes('T') 
    ? new Date(transactionDate).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : '12:00';

  let y = 20;
  const left = 20;
  const right = 190;
  const width = 170;

  // Header Box
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(24, 24, 27);
  doc.text(companyName, left, y);

  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`ID: ${cleanId}`, right, y, { align: 'right' });

  y += 6;
  doc.setFontSize(15);
  doc.setTextColor(9, 9, 11);
  doc.text('COMPROVANTE DE RECEBIMENTO', left, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(`${dateFormatted} às ${timeFormatted}`, right, y, { align: 'right' });

  y += 4;
  doc.setFontSize(8);
  doc.setTextColor(113, 113, 122);
  doc.text('Terminal de Operações Comerciais', left, y);

  y += 4;
  doc.setDrawColor(24, 24, 27);
  doc.setLineWidth(0.8);
  doc.line(left, y, right, y);

  // Big Value Box
  y += 6;
  doc.setFillColor(250, 250, 250);
  doc.setDrawColor(228, 228, 231);
  doc.setLineWidth(0.3);
  doc.roundedRect(left, y, width, 26, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(113, 113, 122);
  doc.text('VALOR LIQUIDADO', 105, y + 6, { align: 'center' });

  doc.setFontSize(18);
  doc.setTextColor(9, 9, 11);
  doc.text(money(installment.value), 105, y + 15, { align: 'center' });

  doc.setFontSize(7.5);
  doc.setTextColor(4, 120, 87);
  doc.text('● TRANSAÇÃO APROVADA & CONCILIADA', 105, y + 22, { align: 'center' });

  y += 32;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(63, 63, 70);
  const p1 = `Declaramos para os devidos fins que recebemos de ${installment.client.toUpperCase()}, o montante integral de ${money(installment.value)}.`;
  const p2 = `Referente à liquidação da parcela Nº ${installment.number || 1} de ${installment.total || 1} vinculada ao produto/serviço: ${(installment.productName || sale?.productName || 'Produto Registrado').toUpperCase()}.`;
  
  doc.text(doc.splitTextToSize(p1, width), left, y);
  y += 10;
  doc.text(doc.splitTextToSize(p2, width), left, y);

  // Table
  y += 12;
  doc.setFillColor(249, 250, 251);
  doc.setDrawColor(228, 228, 231);
  doc.setLineWidth(0.3);
  doc.roundedRect(left, y, width, 32, 2, 2, 'FD');

  const rows = [
    ['PAGADOR(A):', installment.client.toUpperCase()],
    ['CPF / DOCUMENTO:', sale?.clientCpf || 'Registrado em Sistema'],
    ['FORMA DE PAGTO:', (installment.paymentMethod || 'Pix').toUpperCase()],
    ['PRODUTO / SERVIÇO:', (installment.productName || sale?.productName || 'Produto Registrado').toUpperCase()]
  ];

  let ty = y + 5.5;
  for (const [k, v] of rows) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(107, 114, 128);
    doc.text(k, left + 4, ty);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(17, 24, 39);
    doc.text(String(v).substring(0, 50), left + 45, ty);
    ty += 6.5;
  }

  y += 38;
  // Terms
  doc.setFillColor(244, 244, 245);
  doc.roundedRect(left, y, width, 12, 2, 2, 'F');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(113, 113, 122);
  doc.text('Damos por este recibo plena, geral, expressa e irrevogável quitação do valor recebido constante neste comprovante.', 105, y + 7, { align: 'center' });

  y += 20;
  doc.setDrawColor(228, 228, 231);
  doc.setLineWidth(0.3);
  doc.line(left, y, right, y);

  y += 5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(9, 9, 11);
  doc.text(companyName, left, y);
  doc.setFont('courier', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(113, 113, 122);
  doc.text(`DATA LOG: ${new Date(transactionDate).toISOString()}`, right, y, { align: 'right' });

  y += 4;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.text('Sistema Integrado de Conciliação', left, y);
  doc.text('AUTORIZADO ELETRONICAMENTE', right, y, { align: 'right' });

  return doc;
}

/**
 * Generates and downloads Contract PDF instantly (< 50ms) in pure vector format on 1 single A4 page
 */
export async function downloadContractAsPDF(
  sale: Sale,
  settings: Settings,
  installments?: Installment[]
): Promise<{ success: boolean; error?: string }> {
  try {
    const cleanClientName = (sale.client || 'CLIENTE').replace(/\s+/g, '_').toUpperCase();
    const cleanId = (sale.id || '').substring(0, 6).toUpperCase();
    const docPrefix = isSaleReceiptType(sale) ? 'RECIBO_VENDA' : 'CONTRATO';
    const filename = `${docPrefix}_${cleanClientName}_${cleanId}.pdf`;

    // Direct vector generation: Instant execution, zero DOM blocking, zero thread freezes
    const doc = createContractPDFDoc(sale, settings, installments);
    doc.save(filename);

    return { success: true };
  } catch (err: any) {
    console.error('Erro na geração direta jsPDF:', err);
    fallbackPrintContract(sale, settings, installments);
    return { success: false, error: err?.message || 'Falha na geração direta' };
  }
}

/**
 * Generates and downloads Receipt PDF instantly
 */
export async function downloadReceiptAsPDF(
  installment: Installment,
  sale?: Sale,
  settings?: Settings
): Promise<{ success: boolean; error?: string }> {
  try {
    const cleanClientName = (installment.client || 'CLIENTE').replace(/\s+/g, '_').toUpperCase();
    const cleanId = (installment.id || '').substring(0, 6).toUpperCase();
    const filename = `RECIBO_${cleanClientName}_${cleanId}.pdf`;

    const doc = createReceiptPDFDoc(installment, sale, settings);
    doc.save(filename);

    return { success: true };
  } catch (err: any) {
    console.error('Erro ao gerar recibo em PDF:', err);
    return { success: false, error: err?.message };
  }
}

/**
 * Builds a vector A4 PDF report for an archived Register Closing
 */
export function createClosingPDFDoc(
  summary: ResolvedClosingSummary,
  settings: Settings
): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const companyName = (settings.companyName || 'NEXUS COMMERCE').toUpperCase();
  const sellerName = getSystemSellerName(settings);
  const closedAtDate = new Date(summary.closing.closedAt);
  const closedAtFormatted = isNaN(closedAtDate.getTime())
    ? formatLocalDateBR(summary.closing.closedAt)
    : closedAtDate.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  const shortId = (summary.closing.id || '000000').substring(0, 8).toUpperCase();

  const left = 14;
  const right = 196;
  const width = 182;
  let y = 16;

  // 1. Cabeçalho Institucional
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(24, 24, 27);
  doc.text(companyName, left, y);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`REF: FC-${shortId}`, right, y, { align: 'right' });

  y += 6.5;
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text('FECHAMENTO DE CAIXA CONSOLIDADO', left, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(`Encerrado em: ${closedAtFormatted}`, right, y, { align: 'right' });

  y += 5.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(51, 65, 85);
  doc.text(`Ciclo: ${summary.closing.periodName}`, left, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`Responsável: ${sellerName}`, right, y, { align: 'right' });

  y += 4;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.7);
  doc.line(left, y, right, y);

  // 2. Cards Executivos (4 colunas)
  y += 5;
  const gap = 3;
  const cardW = (width - gap * 3) / 4;
  const cardH = 22;

  const cards = [
    {
      label: 'FATURAMENTO REALIZADO',
      value: money(summary.faturamento),
      sub: 'Entradas + Parcelas',
      border: [113, 113, 122] as [number, number, number],
      bg: [244, 244, 245] as [number, number, number],
      valColor: [24, 24, 27] as [number, number, number],
    },
    {
      label: 'RETORNO DE CAPITAL',
      value: money(summary.capitalRecovery),
      sub: `${summary.capitalSharePct.toFixed(1)}% amortização custo`,
      border: [148, 163, 184] as [number, number, number],
      bg: [248, 250, 252] as [number, number, number],
      valColor: [15, 23, 42] as [number, number, number],
    },
    {
      label: 'LUCRO LÍQUIDO REALIZADO',
      value: money(summary.netProfit),
      sub: `Margem ${summary.profitMarginPct.toFixed(1)}%`,
      border: [16, 185, 129] as [number, number, number],
      bg: [236, 253, 245] as [number, number, number],
      valColor: [4, 120, 87] as [number, number, number],
    },
    {
      label: 'TICKET MÉDIO',
      value: money(summary.averageTicket),
      sub: `${summary.salesCount} contrato(s)`,
      border: [203, 213, 225] as [number, number, number],
      bg: [248, 250, 252] as [number, number, number],
      valColor: [15, 23, 42] as [number, number, number],
    },
  ];

  cards.forEach((c, idx) => {
    const cx = left + idx * (cardW + gap);
    doc.setFillColor(c.bg[0], c.bg[1], c.bg[2]);
    doc.setDrawColor(c.border[0], c.border[1], c.border[2]);
    doc.setLineWidth(0.35);
    doc.roundedRect(cx, y, cardW, cardH, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(71, 85, 105);
    doc.text(c.label, cx + 3, y + 5.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(c.valColor[0], c.valColor[1], c.valColor[2]);
    doc.text(c.value, cx + 3, y + 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(c.sub, cx + 3, y + 18.5);
  });

  y += cardH + 6;

  // 3. Quadro de Composição do Ciclo
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  const compH = summary.pendingOverdueCount > 0 ? 27 : 21;
  doc.roundedRect(left, y, width, compH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('COMPOSIÇÃO DO CAIXA E OPERAÇÕES DO CICLO', left + 4, y + 5.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(`Entradas de Novos Contratos: ${money(summary.entriesTotal)}`, left + 4, y + 11.5);
  doc.text(`Parcelas Quitadas no Ciclo: ${money(summary.installmentsTotal)}`, left + 95, y + 11.5);

  doc.text(`Contratos Registrados: ${summary.salesCount} (${money(summary.salesVolume)} em volume total)`, left + 4, y + 17);
  doc.text(
    `Origem dos Dados: ${summary.isLegacySnapshot ? 'Histórico Consolidado' : 'Auditoria Completa'}`,
    left + 95,
    y + 17
  );

  if (summary.pendingOverdueCount > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(185, 28, 28);
    doc.text(
      `Pendências em Atraso no Encerramento: ${summary.pendingOverdueCount} parcela(s) somando ${money(summary.pendingOverdueAmount)}`,
      left + 4,
      y + 23
    );
  }

  y += compH + 7;

  // 4. Contratos do Ciclo (se houver)
  if (summary.cycleSales.length > 0 && y < 235) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(`CONTRATOS CELEBRADOS NO CICLO (${summary.cycleSales.length})`, left, y);
    y += 3.5;

    doc.setFillColor(15, 23, 42);
    doc.rect(left, y, width, 6.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);
    doc.text('CLIENTE', left + 3, y + 4.4);
    doc.text('PRODUTO', left + 56, y + 4.4);
    doc.text('DATA', left + 118, y + 4.4);
    doc.text('ENTRADA', left + 150, y + 4.4, { align: 'right' });
    doc.text('VALOR TOTAL', right - 3, y + 4.4, { align: 'right' });
    y += 6.5;

    const maxSalesRows = Math.min(summary.cycleSales.length, 10);
    for (let i = 0; i < maxSalesRows; i++) {
      const s = summary.cycleSales[i];
      if (i % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(left, y, width, 6, 'F');
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(15, 23, 42);
      doc.text((s.client || 'CLIENTE').slice(0, 26), left + 3, y + 4.2);
      doc.setTextColor(71, 85, 105);
      doc.text((s.productName || 'Aparelho').slice(0, 30), left + 56, y + 4.2);
      doc.text(formatLocalDateBR(s.date || s.createdAt), left + 118, y + 4.2);
      doc.text(money(Number(s.downPayment) || 0), left + 150, y + 4.2, { align: 'right' });
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      doc.text(money(Number(s.total) || 0), right - 3, y + 4.2, { align: 'right' });
      y += 6;
    }

    if (summary.cycleSales.length > maxSalesRows) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text(`* Exibindo ${maxSalesRows} de ${summary.cycleSales.length} contratos do ciclo.`, left, y + 3.5);
      y += 5;
    } else {
      y += 4;
    }
  }

  // 5. Parcelas Quitadas no Ciclo (se houver espaço na página)
  if (summary.cyclePaidInstallments.length > 0 && y < 245) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(`PARCELAS RECEBIDAS NO CICLO (${summary.cyclePaidInstallments.length})`, left, y);
    y += 3.5;

    doc.setFillColor(15, 23, 42);
    doc.rect(left, y, width, 6.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);
    doc.text('CLIENTE', left + 3, y + 4.4);
    doc.text('PRODUTO', left + 56, y + 4.4);
    doc.text('PARCELA', left + 116, y + 4.4);
    doc.text('PAGAMENTO', left + 146, y + 4.4);
    doc.text('RECEBIDO', right - 3, y + 4.4, { align: 'right' });
    y += 6.5;

    const remainingSpaceRows = Math.max(3, Math.floor((272 - y) / 6));
    const maxInstRows = Math.min(summary.cyclePaidInstallments.length, remainingSpaceRows);

    for (let i = 0; i < maxInstRows; i++) {
      const inst = summary.cyclePaidInstallments[i];
      if (i % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(left, y, width, 6, 'F');
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(15, 23, 42);
      doc.text((inst.client || 'CLIENTE').slice(0, 26), left + 3, y + 4.2);
      doc.setTextColor(71, 85, 105);
      doc.text((inst.productName || 'Parcela').slice(0, 28), left + 56, y + 4.2);
      doc.text(`${inst.number}/${inst.total}`, left + 116, y + 4.2);
      doc.text(formatLocalDateBR(inst.paidAt || inst.dueDate), left + 146, y + 4.2);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(4, 120, 87);
      doc.text(money(Number(inst.value) || 0), right - 3, y + 4.2, { align: 'right' });
      y += 6;
    }

    if (summary.cyclePaidInstallments.length > maxInstRows) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `* Exibindo ${maxInstRows} de ${summary.cyclePaidInstallments.length} recebimentos do ciclo.`,
        left,
        y + 3.5
      );
    }
  }

  // 6. Rodapé
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.line(left, 280, right, 280);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text(`FECHAMENTO ARQUIVADO — ${companyName}`, left, 285);
  doc.text(
    `Emissão do PDF: ${new Date().toLocaleString('pt-BR')} • REF: FC-${shortId}`,
    right,
    285,
    { align: 'right' }
  );

  return doc;
}

/**
 * Downloads a specific archived Closing summary as a clean vector A4 PDF
 */
export async function downloadClosingAsPDF(
  summary: ResolvedClosingSummary,
  settings: Settings
): Promise<{ success: boolean; error?: string }> {
  try {
    const cleanPeriod = (summary.closing.periodName || 'FECHAMENTO')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .toUpperCase();
    const shortId = (summary.closing.id || '').substring(0, 6).toUpperCase();
    const filename = `FECHAMENTO_${cleanPeriod}_${shortId}.pdf`;

    const doc = createClosingPDFDoc(summary, settings);
    doc.save(filename);
    return { success: true };
  } catch (err: any) {
    console.error('Erro ao gerar PDF do fechamento:', err);
    return { success: false, error: err?.message || 'Falha ao gerar PDF' };
  }
}

/**
 * Share Contract via Web Share API or direct file download (instant blob)
 */
export async function shareContractFile(
  sale: Sale,
  settings: Settings,
  installments?: Installment[]
): Promise<boolean> {
  const cleanClientName = (sale.client || 'CLIENTE').replace(/\s+/g, '_').toUpperCase();
  const cleanId = (sale.id || '').substring(0, 6).toUpperCase();
  const isReceipt = isSaleReceiptType(sale);
  const filename = `${isReceipt ? 'RECIBO_VENDA' : 'CONTRATO'}_${cleanClientName}_${cleanId}.pdf`;

  try {
    const doc = createContractPDFDoc(sale, settings, installments);
    const pdfBlob = doc.output('blob');
    const file = new File([pdfBlob], filename, { type: 'application/pdf' });

    if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({
        files: [file],
        title: `${isReceipt ? 'Recibo de Venda' : 'Contrato Comercial'} - ${sale.client}`,
        text: `${isReceipt ? 'Recibo de Venda' : 'Instrumento de Compra e Venda'} - ${sale.client} (${sale.productName})`
      });
      return true;
    } else {
      doc.save(filename);
      return true;
    }
  } catch (e) {
    console.error('Erro ao compartilhar contrato:', e);
    return false;
  }
}

/**
 * Native Print with single-page A4 CSS rule
 */
/**
 * Direct Print guaranteeing 100% single-page A4 vector precision (zero signature cut-off)
 */
export function fallbackPrintContract(sale: Sale, settings: Settings, installments?: Installment[]) {
  try {
    const doc = createContractPDFDoc(sale, settings, installments);
    const pdfBlob = doc.output('blob');
    const blobUrl = URL.createObjectURL(pdfBlob);

    // Create an iframe to print the exact PDF without browser layout shifts
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.src = blobUrl;
    document.body.appendChild(iframe);

    iframe.onload = () => {
      setTimeout(() => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } catch (e) {
          window.open(blobUrl, '_blank');
        }
        setTimeout(() => {
          if (document.body.contains(iframe)) {
            document.body.removeChild(iframe);
          }
          URL.revokeObjectURL(blobUrl);
        }, 60000);
      }, 250);
    };
  } catch (err) {
    console.error('Erro ao acionar impressão direta:', err);
    // HTML fallback
    const htmlContent = buildContractHTML(sale, settings, installments);
    const printWindow = window.open('', '_blank', 'width=800,height=900');
    if (printWindow) {
      printWindow.document.write(`
        <!DOCTYPE html>
        <html>
          <head>
            <title>${isSaleReceiptType(sale) ? 'Recibo de Venda' : 'Contrato'} - ${sale.client}</title>
            <meta charset="utf-8">
            <style>
              * { box-sizing: border-box; }
              @page { size: A4 portrait; margin: 6mm 10mm; }
              @media print {
                html, body { margin: 0; padding: 0; background: #fff; }
                body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
              }
              body { margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0f172a; }
            </style>
          </head>
          <body>
            ${htmlContent}
            <script>
              window.onload = function() {
                window.focus();
                window.print();
              };
            </script>
          </body>
        </html>
      `);
      printWindow.document.close();
    }
  }
}

/**
 * Compact HTML for Recibo de Venda (Pix / À Vista e Cartão de Crédito — sem cláusulas contratuais)
 */
export function buildSaleReceiptHTML(sale: Sale, settings: Settings): string {
  const companyName = (settings.companyName || 'NEXUS COMMERCE').toUpperCase();
  const sellerName = getSystemSellerName(settings, sale);
  const dateFormatted = formatLocalDateBR(sale.date || sale.createdAt || new Date());
  const cleanId = (sale.id || '').substring(0, 8).toUpperCase();
  const isPix = sale.saleType === 'pix';
  const cardCount = sale.cardInstallments || sale.installmentsCount || 1;
  const cardDown = Math.max(0, Number(sale.downPayment) || 0);
  const hasCardDownPayment =
    sale.saleType === 'credit_card' &&
    cardDown > 0 &&
    (sale.cardFinancedAmount !== undefined || cardDown < sale.total);
  const cardFinancedAmount = hasCardDownPayment
    ? sale.cardFinancedAmount !== undefined
      ? Math.max(0, Number(sale.cardFinancedAmount))
      : Math.max(0, Number((sale.total - cardDown).toFixed(2)))
    : sale.total;
  const cardInstVal =
    sale.cardInstallmentValue !== undefined
      ? Number(sale.cardInstallmentValue)
      : cardFinancedAmount / Math.max(1, cardCount);
  const cardDownMethod = sale.cardDownPaymentMethod || 'Pix';
  const deviceBasePrice = sale.deviceBasePrice ?? sale.total;
  const warrantyLabel = (sale.warrantyText || '90 dias').trim() || '90 dias';
  const contractImei = (sale.productImei || '').trim();
  const contractRg = (sale.clientRg || '').trim();
  const productUpper = (sale.productName || 'PRODUTO REGISTRADO').toUpperCase();

  const modalidadeBadge = isPix
    ? `<span style="display: inline-block; background-color: #f4f4f5; color: #18181b; border: 1px solid #d4d4d8; padding: 3px 8px; border-radius: 4px; font-weight: 800; font-size: 9.5px;">PIX / À VISTA</span>`
    : `<span style="display: inline-block; background-color: #f4f4f5; color: #18181b; border: 1px solid #d4d4d8; padding: 3px 8px; border-radius: 4px; font-weight: 800; font-size: 9.5px;">CARTÃO DE CRÉDITO (${cardCount}X)</span>`;

  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #0f172a; background-color: #ffffff; padding: 18px 24px 12px 24px; max-width: 760px; min-height: 280mm; margin: 0 auto; line-height: 1.45; font-size: 10.5px; display: flex; flex-direction: column; justify-content: space-between; box-sizing: border-box;">
      <div>
        <div style="border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 14px;">
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 12px;">
            <div style="display: flex; align-items: center; gap: 10px;">
              <svg width="42" height="42" viewBox="0 0 100 100" style="flex-shrink: 0;">
                <defs>
                  <linearGradient id="ncReceiptPdfSilver" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stop-color="#E4E4E7" />
                    <stop offset="50%" stop-color="#A1A1AA" />
                    <stop offset="100%" stop-color="#3F3F46" />
                  </linearGradient>
                  <radialGradient id="ncReceiptPdfBg" cx="35%" cy="28%" r="72%">
                    <stop offset="0%" stop-color="#1B1F27" />
                    <stop offset="100%" stop-color="#000000" />
                  </radialGradient>
                </defs>
                <polygon points="50,3 93,26 93,74 50,97 7,74 7,26" fill="url(#ncReceiptPdfBg)" stroke="url(#ncReceiptPdfSilver)" stroke-width="5" stroke-linejoin="round" />
                <polygon points="50,11 86,30.5 86,69.5 50,89 14,69.5 14,30.5" fill="none" stroke="rgba(228,228,231,0.35)" stroke-width="1.4" stroke-linejoin="round" />
                <text x="50" y="59" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-weight="800" font-size="31" letter-spacing="-1" fill="#F4F4F5">NC</text>
              </svg>
              <div>
                <span style="font-size: 11px; font-weight: 900; color: #18181b; text-transform: uppercase; letter-spacing: 0.8px; display: block;">${companyName}</span>
                <h1 style="font-size: 16.5px; font-weight: 900; text-transform: uppercase; margin: 2px 0; color: #0f172a; letter-spacing: 0.2px;">
                  Recibo de Venda
                </h1>
                <span style="font-size: 9.5px; color: #64748b; font-weight: 600;">Comprovante Comercial de Aquisição, Pagamento e Garantia</span>
              </div>
            </div>
            <div style="text-align: right; font-size: 9.5px;">
              <div style="background-color: #f1f5f9; padding: 3px 8px; border-radius: 4px; border: 1px solid #e2e8f0; font-family: monospace; font-weight: 800; color: #0f172a; display: inline-block;">
                Nº: RV-${cleanId}
              </div>
              <div style="margin-top: 2px; color: #64748b; font-weight: 600;">Emissão: <strong>${dateFormatted}</strong></div>
            </div>
          </div>
        </div>

        <div style="background-color: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 12px 14px; margin-bottom: 16px;">
          <div style="font-size: 10px; font-weight: 800; text-transform: uppercase; color: #0f172a; letter-spacing: 0.5px; margin-bottom: 8px; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; display: flex; justify-content: space-between; align-items: center;">
            <span>📋 Quadro-Resumo da Transação</span>
            ${modalidadeBadge}
          </div>

          <table style="width: 100%; border-collapse: collapse; font-size: 10px;">
            <tr>
              <td style="padding: 3px 0; color: #64748b; width: 22%;"><strong>Comprador(a):</strong></td>
              <td style="padding: 3px 0; color: #0f172a; font-weight: 700;">${(sale.client || 'CLIENTE').toUpperCase()}</td>
              <td style="padding: 3px 0; color: #64748b; width: 20%;"><strong>CPF${contractRg ? ' / RG' : ' / Doc'}:</strong></td>
              <td style="padding: 3px 0; color: #0f172a; font-weight: 700;">${sale.clientCpf || 'Registrado em Sistema'}${contractRg ? ` • RG: ${contractRg}` : ''}</td>
            </tr>
            <tr>
              <td style="padding: 3px 0; color: #64748b; vertical-align: top;"><strong>Telefone:</strong></td>
              <td style="padding: 3px 0; color: #0f172a; font-weight: 600; vertical-align: top;">${sale.clientPhone || 'N/A'}</td>
              <td style="padding: 3px 0; color: #64748b; vertical-align: top;"><strong>Endereço:</strong></td>
              <td style="padding: 3px 0; color: #0f172a; font-weight: 600; vertical-align: top; word-break: break-word;">${sale.clientAddress || 'Conforme cadastro em sistema'}</td>
            </tr>
            <tr>
              <td style="padding: 3px 0; color: #64748b;"><strong>Produto / Bem:</strong></td>
              ${contractImei
                ? `<td style="padding: 3px 0; color: #0f172a; font-weight: 700;">${productUpper}</td>
                   <td style="padding: 3px 0; color: #64748b;"><strong>IMEI / Série:</strong></td>
                   <td style="padding: 3px 0; color: #0f172a; font-weight: 700; font-family: monospace;">${contractImei}</td>`
                : `<td style="padding: 3px 0; color: #0f172a; font-weight: 700;" colspan="3">${productUpper}</td>`
              }
            </tr>
            <tr>
              <td style="padding: 3px 0; color: #64748b;"><strong>Garantia:</strong></td>
              <td style="padding: 3px 0; color: #0f172a; font-weight: 700;">${warrantyLabel}</td>
              <td style="padding: 3px 0; color: #64748b;"><strong>Forma Pagto:</strong></td>
              <td style="padding: 3px 0; color: #0f172a; font-weight: 700;">${
                isPix
                  ? 'Pix / À Vista (Confirmado)'
                  : hasCardDownPayment
                    ? `Entrada (${cardDownMethod}) + Cartão (${cardCount}x)`
                    : `Cartão de Crédito (${cardCount}x de ${money(cardInstVal)})`
              }</td>
            </tr>
            ${isPix
              ? `<tr>
                   <td style="padding: 3px 0; color: #64748b;"><strong>Valor Pago:</strong></td>
                   <td style="padding: 3px 0; color: #15803d; font-weight: 800; font-size: 12px;">${money(sale.total)}</td>
                   <td style="padding: 3px 0; color: #64748b;"><strong>Situação:</strong></td>
                   <td style="padding: 3px 0; color: #15803d; font-weight: 700;">Quitado à Vista</td>
                 </tr>`
              : hasCardDownPayment
                ? `<tr>
                     <td style="padding: 3px 0; color: #64748b;"><strong>Valor Aparelho:</strong></td>
                     <td style="padding: 3px 0; color: #0f172a; font-weight: 700;">${money(deviceBasePrice)}</td>
                     <td style="padding: 3px 0; color: #64748b;"><strong>Entrada (${cardDownMethod}):</strong></td>
                     <td style="padding: 3px 0; color: #15803d; font-weight: 700;">${money(cardDown)}</td>
                   </tr>
                   <tr>
                     <td style="padding: 3px 0; color: #64748b;"><strong>Parc. Cartão:</strong></td>
                     <td style="padding: 3px 0; color: #0f172a; font-weight: 700;">${money(cardFinancedAmount)} (${cardCount}x de ${money(cardInstVal)})</td>
                     <td style="padding: 3px 0; color: #64748b;"><strong>Valor Total:</strong></td>
                     <td style="padding: 3px 0; color: #0f172a; font-weight: 800; font-size: 12px;">${money(sale.total)}</td>
                   </tr>`
                : `<tr>
                     <td style="padding: 3px 0; color: #64748b;"><strong>Valor Aparelho:</strong></td>
                     <td style="padding: 3px 0; color: #0f172a; font-weight: 700;">${money(deviceBasePrice)}</td>
                     <td style="padding: 3px 0; color: #64748b;"><strong>Total Cobrado:</strong></td>
                     <td style="padding: 3px 0; color: #0f172a; font-weight: 800; font-size: 12px;">${money(sale.total)}</td>
                   </tr>`
            }
          </table>
        </div>

        <div style="background-color: #f4f4f5; border: 1px solid #d4d4d8; border-radius: 6px; padding: 14px 16px; color: #334155; font-size: 10px; line-height: 1.55;">
          <strong style="color: #0f172a; text-transform: uppercase; display: block; font-size: 10px; margin-bottom: 4px;">
            Declaração de Recebimento, Quitação e Garantia
          </strong>
          <p style="margin: 0; text-align: justify;">
            ${isPix
              ? `Confirmamos o recebimento integral do valor de <strong>${money(sale.total)}</strong> via <strong>Pix / À Vista</strong> referente à venda do aparelho <strong>${productUpper}</strong>${contractImei ? ` (IMEI/Série: <strong>${contractImei}</strong>)` : ''}, entregue ao comprador em plenas condições de funcionamento, com garantia de <strong>${warrantyLabel}</strong>.`
              : hasCardDownPayment
                ? `Confirmamos a operação comercial referente à venda do aparelho <strong>${productUpper}</strong>${contractImei ? ` (IMEI/Série: <strong>${contractImei}</strong>)` : ''}, no valor de <strong>${money(deviceBasePrice)}</strong>, com entrada de <strong>${money(cardDown)}</strong> via <strong>${cardDownMethod}</strong> e saldo parcelado no <strong>Cartão de Crédito</strong> de <strong>${money(cardFinancedAmount)}</strong> em <strong>${cardCount}x de ${money(cardInstVal)}</strong> (valor total de <strong>${money(sale.total)}</strong>), entregue ao comprador em plenas condições de funcionamento, com garantia de <strong>${warrantyLabel}</strong>.`
                : `Confirmamos a operação comercial via <strong>Cartão de Crédito</strong> em <strong>${cardCount}x de ${money(cardInstVal)}</strong> (total cobrado de <strong>${money(sale.total)}</strong>) referente à venda do aparelho <strong>${productUpper}</strong>${contractImei ? ` (IMEI/Série: <strong>${contractImei}</strong>)` : ''}, entregue ao comprador em plenas condições de funcionamento, com garantia de <strong>${warrantyLabel}</strong>.`
            }
          </p>
        </div>
      </div>

      <div style="margin-top: 24px;">
        <div style="padding-top: 10px; border-top: 1px solid #cbd5e1;">
          <p style="text-align: center; font-size: 9px; color: #64748b; margin-bottom: 28px; font-style: italic;">
            Documento emitido para comprovação de aquisição, pagamento e garantia.
          </p>
          <div style="display: flex; justify-content: space-between; gap: 36px; padding: 0 16px;">
            <div style="flex: 1; text-align: center;">
              <div style="height: 36px;"></div>
              <div style="border-top: 1.2px solid #334155; margin-bottom: 4px;"></div>
              <strong style="font-size: 10px; text-transform: uppercase; color: #0f172a; display: block;">${sellerName}</strong>
              <span style="font-size: 8px; color: #64748b; font-weight: 700; text-transform: uppercase;">Vendedor(a) / Emissor</span>
            </div>
            <div style="flex: 1; text-align: center;">
              <div style="height: 36px;"></div>
              <div style="border-top: 1.2px solid #334155; margin-bottom: 4px;"></div>
              <strong style="font-size: 10px; text-transform: uppercase; color: #0f172a; display: block;">${(sale.client || 'CLIENTE').toUpperCase()}</strong>
              <span style="font-size: 8px; color: #64748b; font-weight: 700; text-transform: uppercase;">Comprador(a)${contractRg ? ` • RG: ${contractRg}` : ''}</span>
            </div>
          </div>
        </div>

        <div style="margin-top: 12px; padding-top: 6px; border-top: 1px dashed #e2e8f0; font-size: 7.5px; color: #64748b; font-family: monospace;">
          <div style="display: flex; justify-content: space-between;">
            <span>Autenticação: ${(sale.id || '').toUpperCase()} • Recibo de Venda</span>
            <span>Via Original Digital • Emissão: ${dateFormatted}</span>
          </div>
        </div>
      </div>
    </div>
  `;
}

/**
 * Compact HTML for preview and print that fits and utilizes 1 single A4 page
 */
export function buildContractHTML(sale: Sale, settings: Settings, installments?: Installment[]): string {
  if (isSaleReceiptType(sale)) {
    return buildSaleReceiptHTML(sale, settings);
  }
  const companyName = (settings.companyName || 'NEXUS COMMERCE').toUpperCase();
  const sellerName = getSystemSellerName(settings, sale);
  const dateFormatted = formatLocalDateBR(sale.date || sale.createdAt || new Date());
  const cleanId = (sale.id || '').substring(0, 8).toUpperCase();
  
  let dueDay = '—';
  if (installments && installments.length > 0) {
    const matchingInst = installments.find(i => i.saleId === sale.id);
    if (matchingInst?.dueDate) {
      dueDay = extractDueDay(matchingInst.dueDate);
    }
  }
  if (dueDay === '—' && sale.date) {
    dueDay = extractDueDay(sale.date);
  }

  const downPayment = sale.downPayment || 0;
  const installmentsCount = sale.installmentsCount || 1;
  const installmentVal = sale.installmentValue || 0;
  const isInterest = !!sale.isInterestOnly;
  const interestRate = sale.interestRate || 0;
  const contractImei = (sale.productImei || '').trim();

  const modalidadeBadge = isInterest 
    ? `<span style="display: inline-block; background-color: #f4f4f5; color: #18181b; border: 1px solid #d4d4d8; padding: 3px 8px; border-radius: 4px; font-weight: 800; font-size: 9.5px;">JUROS MENSAIS (${interestRate}% A.M.)</span>`
    : `<span style="display: inline-block; background-color: #e0f2fe; color: #0369a1; padding: 3px 8px; border-radius: 4px; font-weight: 800; font-size: 9.5px;">PARCELAMENTO DIRETO</span>`;

  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #0f172a; background-color: #ffffff; padding: 18px 24px 12px 24px; max-width: 760px; min-height: 280mm; margin: 0 auto; line-height: 1.45; font-size: 10.5px; display: flex; flex-direction: column; justify-content: space-between; box-sizing: border-box;">
      
      <div>
        <!-- Cabeçalho Institucional -->
        <div style="border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 12px;">
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 12px;">
            <div style="display: flex; align-items: center; gap: 10px;">
              <svg width="42" height="42" viewBox="0 0 100 100" style="flex-shrink: 0;">
                <defs>
                  <linearGradient id="ncContractPdfSilver" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stop-color="#E4E4E7" />
                    <stop offset="50%" stop-color="#A1A1AA" />
                    <stop offset="100%" stop-color="#3F3F46" />
                  </linearGradient>
                  <radialGradient id="ncContractPdfBg" cx="35%" cy="28%" r="72%">
                    <stop offset="0%" stop-color="#1B1F27" />
                    <stop offset="100%" stop-color="#000000" />
                  </radialGradient>
                </defs>
                <polygon points="50,3 93,26 93,74 50,97 7,74 7,26" fill="url(#ncContractPdfBg)" stroke="url(#ncContractPdfSilver)" stroke-width="5" stroke-linejoin="round" />
                <polygon points="50,11 86,30.5 86,69.5 50,89 14,69.5 14,30.5" fill="none" stroke="rgba(228,228,231,0.35)" stroke-width="1.4" stroke-linejoin="round" />
                <text x="50" y="59" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-weight="800" font-size="31" letter-spacing="-1" fill="#F4F4F5">NC</text>
              </svg>
              <div>
                <span style="font-size: 11px; font-weight: 900; color: #18181b; text-transform: uppercase; letter-spacing: 0.8px; display: block;">${companyName}</span>
                <h1 style="font-size: 16.5px; font-weight: 900; text-transform: uppercase; margin: 2px 0; color: #0f172a; letter-spacing: 0.2px;">
                  Contrato de Compra e Venda
                </h1>
                <span style="font-size: 9.5px; color: #64748b; font-weight: 600;">Instrumento Particular de Compromisso de Venda e Confissão de Dívida</span>
              </div>
            </div>
            <div style="text-align: right; font-size: 9.5px;">
              <div style="background-color: #f1f5f9; padding: 3px 8px; border-radius: 4px; border: 1px solid #e2e8f0; font-family: monospace; font-weight: 800; color: #0f172a; display: inline-block;">
                Nº: CT-${cleanId}
              </div>
              <div style="margin-top: 2px; color: #64748b; font-weight: 600;">Emissão: <strong>${dateFormatted}</strong></div>
            </div>
          </div>
        </div>

        <!-- QUADRO-RESUMO DAS CONDIÇÕES COMERCIAIS -->
        <div style="background-color: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 14px; margin-bottom: 12px;">
          <div style="font-size: 10px; font-weight: 800; text-transform: uppercase; color: #0f172a; letter-spacing: 0.5px; margin-bottom: 6px; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; display: flex; justify-content: space-between; align-items: center;">
            <span>📋 Quadro-Resumo da Transação</span>
            ${modalidadeBadge}
          </div>
          
          <table style="width: 100%; border-collapse: collapse; font-size: 10px;">
            <tr>
              <td style="padding: 2.5px 0; color: #64748b; width: 22%;"><strong>Comprador(a):</strong></td>
              <td style="padding: 2.5px 0; color: #0f172a; font-weight: 700;">${(sale.client || 'CLIENTE').toUpperCase()}</td>
              <td style="padding: 2.5px 0; color: #64748b; width: 20%;"><strong>CPF${(sale.clientRg || '').trim() ? ' / RG' : ' / Doc'}:</strong></td>
              <td style="padding: 2.5px 0; color: #0f172a; font-weight: 700;">${sale.clientCpf || 'Registrado em Sistema'}${(sale.clientRg || '').trim() ? ` • RG: ${(sale.clientRg || '').trim()}` : ''}</td>
            </tr>
            <tr>
              <td style="padding: 2.5px 0; color: #64748b; vertical-align: top;"><strong>Telefone:</strong></td>
              <td style="padding: 2.5px 0; color: #0f172a; font-weight: 600; vertical-align: top;">${sale.clientPhone || 'N/A'}</td>
              <td style="padding: 2.5px 0; color: #64748b; vertical-align: top;"><strong>Endereço:</strong></td>
              <td style="padding: 2.5px 0; color: #0f172a; font-weight: 600; vertical-align: top; word-break: break-word;">${sale.clientAddress || 'Conforme cadastro em sistema'}</td>
            </tr>
            <tr>
              <td style="padding: 2.5px 0; color: #64748b;"><strong>Produto / Bem:</strong></td>
              ${contractImei
                ? `<td style="padding: 2.5px 0; color: #0f172a; font-weight: 700;">${(sale.productName || 'BEM OU SERVIÇO REGISTRADO').toUpperCase()}</td>
                   <td style="padding: 2.5px 0; color: #64748b;"><strong>IMEI:</strong></td>
                   <td style="padding: 2.5px 0; color: #0f172a; font-weight: 700; font-family: monospace;">${contractImei}</td>`
                : `<td style="padding: 2.5px 0; color: #0f172a; font-weight: 700;" colspan="3">${(sale.productName || 'BEM OU SERVIÇO REGISTRADO').toUpperCase()}</td>`
              }
            </tr>
            <tr>
              <td style="padding: 2.5px 0; color: #64748b;"><strong>Valor Total:</strong></td>
              <td style="padding: 2.5px 0; color: #0f172a; font-weight: 800; font-size: 12px;">${money(sale.total)}</td>
              <td style="padding: 2.5px 0; color: #64748b;"><strong>Entrada Paga:</strong></td>
              <td style="padding: 2.5px 0; color: ${downPayment > 0 ? '#15803d' : '#64748b'}; font-weight: 700;">${downPayment > 0 ? money(downPayment) : 'Sem entrada'}</td>
            </tr>
            <tr>
              <td style="padding: 2.5px 0; color: #64748b;"><strong>Plano de Pagto:</strong></td>
              <td style="padding: 2.5px 0; color: #0f172a; font-weight: 700;">
                ${isInterest ? `${installmentsCount} parcelas de juros de ${money(installmentVal)}` : `${installmentsCount} parcelas de ${money(installmentVal)}`}
              </td>
              <td style="padding: 2.5px 0; color: #64748b;"><strong>Vencimento:</strong></td>
              <td style="padding: 2.5px 0; color: #0f172a; font-weight: 700;">Todo dia <strong>${dueDay}</strong> de cada mês</td>
            </tr>
          </table>
        </div>

        <!-- CLÁUSULAS CONTRATUAIS DETALHADAS -->
        <div style="color: #334155; font-size: 9.6px; line-height: 1.42;">
          
          <div style="margin-bottom: 7px;">
            <strong style="color: #0f172a; text-transform: uppercase; display: block; font-size: 10px;">
              Cláusula 1ª – Das Partes Contratantes
            </strong>
            <p style="margin: 2px 0 0 0; text-align: justify;">
              Pelo presente instrumento, de um lado denominada(o) <strong>VENDEDOR(A)</strong>: <strong>${sellerName}</strong>; e de outro lado denominada(o) <strong>COMPRADOR(A)</strong>: <strong>${(sale.client || 'CLIENTE').toUpperCase()}</strong>, CPF/Doc nº <strong>${sale.clientCpf || 'N/A'}</strong>${(sale.clientRg || '').trim() ? `, RG nº <strong>${(sale.clientRg || '').trim()}</strong>` : ''}, tel <strong>${sale.clientPhone || 'N/A'}</strong>${sale.clientAddress ? `, residente em ${sale.clientAddress}` : ''}, firmam o presente compromisso de compra e venda mercantil.
            </p>
          </div>

          <div style="margin-bottom: 7px;">
            <strong style="color: #0f172a; text-transform: uppercase; display: block; font-size: 10px;">
              Cláusula 2ª – Do Objeto e Reserva de Domínio
            </strong>
            <p style="margin: 2px 0 0 0; text-align: justify;">
              O presente contrato tem por objeto a venda com reserva de domínio (nos termos do art. 521 e seguintes do Código Civil) do bem: <strong>${(sale.productName || 'PRODUTO REGISTRADO').toUpperCase()}${contractImei ? ` (IMEI: ${contractImei})` : ''}</strong>, entregue em perfeitas condições de uso, conferido e aceito pelo Comprador. A propriedade resolúvel do bem permanece com o VENDEDOR até a liquidação integral de todas as parcelas pactuadas neste instrumento.
            </p>
          </div>

          <div style="margin-bottom: 7px;">
            <strong style="color: #0f172a; text-transform: uppercase; display: block; font-size: 10px;">
              Cláusula 3ª – Do Preço, Condições e Amortização
            </strong>
            <p style="margin: 2px 0 0 0; text-align: justify;">
              O valor total estipulado é de <strong>${money(sale.total)}</strong>, a ser liquidado conforme discriminado no Quadro-Resumo, com vencimento estipulado para todo dia <strong>${dueDay}</strong> de cada mês subsequente. Fica assegurado ao COMPRADOR o direito de realizar quitações antecipadas ou amortizações extraordinárias a qualquer momento com abatimento proporcional da dívida.
            </p>
          </div>

          <div style="margin-bottom: 7px;">
            <strong style="color: #0f172a; text-transform: uppercase; display: block; font-size: 10px;">
              Cláusula 4ª – Da Tolerância, Encargos e Restrição por Atraso
            </strong>
            <p style="margin: 2px 0 0 0; text-align: justify;">
              EVENTUAL ATRASO NA QUITAÇÃO DE PARCELAS ACARRETARÁ MULTA MORATÓRIA DE 2% (DOIS POR CENTO) SOBRE O VALOR VENCIDO, ACRESCIDA DE JUROS DE MORA DE 1% (UM POR CENTO) AO MÊS, CALCULADOS <em>PRO RATA DIE</em> ATÉ A EFETIVA QUITAÇÃO. APÓS 3 (TRÊS) DIAS CORRIDOS DE ATRASO, O VENDEDOR FICA AUTORIZADO A APLICAR RESTRIÇÃO PARCIAL DE FUNCIONALIDADES DO APARELHO, EXIBINDO NA TELA O CONTATO PARA NEGOCIAÇÃO. PERSISTINDO A INADIMPLÊNCIA APÓS 5 (CINCO) DIAS CORRIDOS DE ATRASO, O VENDEDOR FICA AUTORIZADO A REALIZAR O BLOQUEIO TOTAL DO FUNCIONAMENTO DO APARELHO ATÉ A REGULARIZAÇÃO DO DÉBITO. O DESBLOQUEIO SERÁ EFETUADO EM ATÉ 24 (VINTE E QUATRO) HORAS APÓS A CONFIRMAÇÃO DO PAGAMENTO INTEGRAL. Fica expressamente proibida qualquer tentativa de remoção, formatação clandestina ou burla do sistema de segurança do dispositivo pelo comprador, sob pena de vencimento antecipado de todo o saldo devedor e adoção das medidas legais cabíveis.
            </p>
          </div>

          <div style="margin-bottom: 7px;">
            <strong style="color: #0f172a; text-transform: uppercase; display: block; font-size: 10px;">
              Cláusula 5ª – Da Eficácia, Notificações e Confissão de Dívida
            </strong>
            <p style="margin: 2px 0 0 0; text-align: justify;">
              As partes reconhecem a plena validade jurídica deste instrumento eletrônico e de seus respectivos comprovantes, constituindo confissão líquida, certa e exigível de dívida nos termos do art. 784, inciso III do Código de Processo Civil Brasileiro. Fica acordado que avisos, notificações e cobranças enviadas por meio do aplicativo de mensagens WhatsApp ao número cadastrado pelo Comprador possuem plena validade jurídica para fins de comunicação formal.
            </p>
          </div>

          <div style="margin-bottom: 8px;">
            <strong style="color: #0f172a; text-transform: uppercase; display: block; font-size: 10px;">
              Cláusula 6ª – Do Foro
            </strong>
            <p style="margin: 2px 0 0 0; text-align: justify;">
              Para dirimir quaisquer controvérsias oriundas deste instrumento, fica eleito o foro da comarca da sede do Vendedor.
            </p>
          </div>
        </div>
      </div>

      <!-- Assinaturas e Rodapé -->
      <div style="margin-top: 14px;">
        <div style="padding-top: 8px; border-top: 1px solid #cbd5e1;">
          <p style="text-align: center; font-size: 9px; color: #64748b; margin-bottom: 24px; font-style: italic;">
            E por estarem justos e acordados, firmam o presente compromisso.
          </p>

          <div style="display: flex; justify-content: space-between; gap: 36px; padding: 0 16px;">
            <div style="flex: 1; text-align: center;">
              <div style="height: 38px;"></div>
              <div style="border-top: 1.2px solid #334155; margin-bottom: 4px;"></div>
              <strong style="font-size: 10px; text-transform: uppercase; color: #0f172a; display: block;">${sellerName}</strong>
              <span style="font-size: 8px; color: #64748b; font-weight: 700; text-transform: uppercase;">Vendedor(a)</span>
            </div>
            <div style="flex: 1; text-align: center;">
              <div style="height: 38px; display: flex; align-items: flex-end; justify-content: center;">
                ${sale.signatureImage || sale.signature?.signatureImage 
                  ? `<img src="${sale.signatureImage || sale.signature?.signatureImage}" style="max-height: 36px; max-width: 170px; object-fit: contain; margin-bottom: 2px;" alt="Assinatura" />` 
                  : ''}
              </div>
              <div style="border-top: 1.2px solid #334155; margin-bottom: 4px;"></div>
              <strong style="font-size: 10px; text-transform: uppercase; color: #0f172a; display: block;">${(sale.client || 'CLIENTE').toUpperCase()}</strong>
              <span style="font-size: 8px; color: #64748b; font-weight: 700; text-transform: uppercase;">Comprador(a)${(sale.clientRg || '').trim() ? ` • RG: ${(sale.clientRg || '').trim()}` : ''}</span>
              ${(sale.isSigned || sale.signature?.signed) 
                ? `<div style="font-size: 7.5px; font-weight: 800; color: #15803d; margin-top: 2px;">[ ASSINADO DIGITALMENTE ]</div>` 
                : ''}
            </div>
          </div>
        </div>

        <!-- Rodapé de Autenticação com Rastro Jurídico -->
        <div style="margin-top: 12px; padding-top: 6px; border-top: 1px dashed #e2e8f0; font-size: 7.5px; color: #64748b; font-family: monospace;">
          ${(sale.isSigned || sale.signature?.signed) && (sale.signatureHash || sale.signature?.signatureHash) ? `
            <div style="display: flex; justify-content: space-between; margin-bottom: 2px;">
              <span>HASH: ${(sale.signature?.signatureHash || sale.signatureHash || '').substring(0, 36)}...</span>
              <span>IP: ${sale.signature?.signerIp || sale.signerIp || 'Registrado'} • ${sale.signature?.signedAtFormatted || dateFormatted}</span>
            </div>
            <div style="color: #94a3b8; font-size: 7px;">
              ACEITE DIGITAL VINCULADO VIA WEB • MP 2.200-2/2001 E ART. 784, III CPC • INTEGRIDADE GARANTIDA
            </div>
          ` : `
            <div style="display: flex; justify-content: space-between;">
              <span>Autenticação: ${(sale.id || '').toUpperCase()}</span>
              <span>Via Original Digital • Emissão: ${dateFormatted}</span>
            </div>
          `}
        </div>
      </div>

    </div>
  `;
}
