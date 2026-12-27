import type {
  CaptureTargetModule,
  ExpenseCategory,
  ParsedCaptureItem,
  TaskCategory,
  UrgencyLevel,
} from '../types/models';
import { addDaysISO, formatISO, pad2, todayISO } from '../utils/dates';
import { parseMoneyToken } from '../utils/currency';

function stripAccents(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function makeId(idx: number): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `cap-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`;
}

const WEEKDAY_MAP: Record<string, number> = {
  domingo: 0,
  lunes: 1,
  martes: 2,
  miercoles: 3,
  jueves: 4,
  viernes: 5,
  sabado: 6,
};

const MONTH_MAP: Record<string, number> = {
  enero: 0,
  febrero: 1,
  marzo: 2,
  abril: 3,
  mayo: 4,
  junio: 5,
  julio: 6,
  agosto: 7,
  septiembre: 8,
  setiembre: 8,
  octubre: 9,
  noviembre: 10,
  diciembre: 11,
};

const ACTION_STARTER_RE =
  /^(comprar|pagar|reunion|reunión|cita|entrega|llamar|hacer|ir|revisar|enviar|sacar|llevar|limpiar|organizar|estudiar|trabajar|agendar|programar|recordar|cobrar|abonar|ahorrar|recibo|factura|almuerzo|cena|desayuno|consulta|clase|entrevista|medico|médico|veterinario|pasear|bajar|subir|escribir|arreglar|reparar|sueldo|nomina|nómina|ingreso|gaste|gasté|pague|pagué|compre|compré|quiero|deseo|debo|renovar|depositar|transferir)\b/i;

const NOUN_PAIR_LEFT_RE = /\b(agua|luz|gas|internet|comida|aseo|pan|leche|carne|cafe|café|frutas|verduras|perros|perritas|gatos|gato|gatitos|casa|oficina)$/i;

/**
 * Splits a natural-language Spanish quick-capture message into distinct actionable items
 * without breaking formatted numbers (45.000, 12,50), times (a.m./p.m.), or tight noun pairs.
 */
export function splitQuickCaptureText(input: string): string[] {
  const normalized = input.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  // Temporarily protect a.m. / p.m. and numeric separators
  let safe = normalized
    .replace(/\b(a)\.\s*(m)\./gi, '$1__DOT__$2__DOT__')
    .replace(/\b(p)\.\s*(m)\./gi, '$1__DOT__$2__DOT__')
    .replace(/(\d)\.(\d)/g, '$1__NUMDOT__$2')
    .replace(/(\d),(\d)/g, '$1__NUMCOMMA__$2');

  // Split on explicit delimiters: newlines, semicolons, periods, commas
  const coarseParts = safe
    .split(/(?:\n+|;\s*|\.\s+|\.\s*$|,\s*)/)
    .map((part) => part.trim())
    .filter(Boolean);

  const finalParts: string[] = [];

  for (const part of coarseParts) {
    // Split on " además ", " también ", " y ", " e " cautiously
    const tokens = part.split(/\s+(?:adem[aá]s|tambi[eé]n|luego|despu[eé]s)\s+/i);
    for (const token of tokens) {
      const subChunks = splitBySpanishConjunction(token.trim());
      for (const sc of subChunks) {
        const restored = sc
          .replace(/^[\s\-•*]+/, '')
          .replace(/[,;.\s]+$/, '')
          .replace(/__DOT__/g, '.')
          .replace(/__NUMDOT__/g, '.')
          .replace(/__NUMCOMMA__/g, ',')
          .trim();
        if (restored.length >= 2) {
          finalParts.push(restored);
        }
      }
    }
  }

  return finalParts;
}

function splitBySpanishConjunction(chunk: string): string[] {
  const re = /\s+(?:y|e)\s+/gi;
  const parts: string[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = re.exec(chunk)) !== null) {
    const left = chunk.slice(lastIndex, match.index).trim();
    const right = chunk.slice(match.index + match[0].length).trim();

    if (!left || !right) continue;

    // Keep tight noun pairs like "pagar agua y luz" or "comida y agua de las perritas" together
    const leftNorm = stripAccents(left);
    const rightNorm = stripAccents(right);
    const rightFirstWord = rightNorm.split(/\s+/)[0] || '';
    const leftLooksLikeTightPair =
      NOUN_PAIR_LEFT_RE.test(leftNorm) &&
      !ACTION_STARTER_RE.test(right) &&
      right.split(/\s+/).length <= 3 &&
      !/\b(a las|el lunes|el martes|el miercoles|el miércoles|el jueves|el viernes|el sabado|el sábado|el domingo|mañana|\$)\b/i.test(
        right
      );

    // Keep debt/repayment continuations together: "mi tío me debía 50.000 y ya me los pagó"
    const isRepaymentContinuation =
      /\b(?:me|nos)\s+(?:debia|debian|debio|debieron)\b/.test(leftNorm) &&
      /\b(?:ya\s+)?(?:me|nos)\b/.test(rightNorm) &&
      /\b(pago|pagaron|devolvio|devolvieron|transfirio|transfirieron|consigno|consignaron|dio|dieron|deposito|depositaron|saldo|saldaron|abono|abonaron|paso|pasaron|mando|mandaron|envio|enviaron)\b/.test(
        rightNorm
      );

    const isObjectPronounContinuation = /^(?:ya\s+|ayer\s+|hoy\s+)?(?:me|nos)\s+(?:lo|la|los|las)\s+/.test(
      rightNorm
    );

    // Don't split "hoy y mañana" or "lunes y martes"
    const leftIsWeekday = Boolean(WEEKDAY_MAP[stripAccents(left.split(/\s+/).pop() || '')] !== undefined);
    const rightIsWeekday = Boolean(WEEKDAY_MAP[rightFirstWord] !== undefined);

    if (
      leftLooksLikeTightPair ||
      isRepaymentContinuation ||
      isObjectPronounContinuation ||
      (leftIsWeekday && rightIsWeekday)
    ) {
      continue;
    }

    // Split when right side starts an action, has a time/date/amount cue, or left has >= 2 words
    const rightHasStrongCue =
      ACTION_STARTER_RE.test(right) ||
      /\b(le\s+debo|les\s+debo|me\s+debe|nos\s+debe|le\s+preste)\b/i.test(rightNorm) ||
      /\$|\d{1,2}:\d{2}|\b(a las|pm|am|a\.m|p\.m|mañana|hoy|el\s+(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo))\b/i.test(
        right
      );

    if (rightHasStrongCue || left.split(/\s+/).length >= 3) {
      parts.push(left);
      lastIndex = match.index + match[0].length;
    }
  }

  parts.push(chunk.slice(lastIndex).trim());
  return parts.filter(Boolean);
}

function extractAmount(text: string): { amount?: number; matchedText?: string } {
  // Priority 1: explicit currency symbol or code
  const explicitRe =
    /(?:(?:\$|€|s\/|cop|usd|mxn|eur|pen)\s*)(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)(\s*(?:mil|mill[oó]n|k|m)\b)?/i;
  const m1 = text.match(explicitRe);
  if (m1) {
    const token = `${m1[1]}${m1[2] || ''}`;
    const value = parseMoneyToken(token);
    if (value !== undefined) {
      return { amount: value, matchedText: m1[0] };
    }
  }

  // Priority 2: trailing currency/unit word (e.g. "45000 pesos", "20 mil", "15k", "80 dolares")
  const unitRe =
    /\b(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(mil|k|millones?|pesos|d[oó]lares|dolares|euros|soles|cop|usd|mxn|eur|pen)\b/i;
  const m2 = text.match(unitRe);
  if (m2) {
    const unit = stripAccents(m2[2]);
    const suffix = unit === 'mil' || unit === 'k' ? unit : unit.startsWith('millon') ? 'm' : '';
    const value = parseMoneyToken(`${m2[1]}${suffix}`);
    if (value !== undefined) {
      return { amount: value, matchedText: m2[0] };
    }
  }

  // Priority 3: large standalone formatted number (e.g. 45.000 or 120000) not part of date/time
  const plainBigRe = /\b(\d{1,3}(?:\.\d{3})+|\d{4,})\b/;
  const m3 = text.match(plainBigRe);
  if (m3 && !/\b(202\d|203\d)\b/.test(m3[1])) {
    const value = parseMoneyToken(m3[1]);
    if (value !== undefined && value >= 100) {
      return { amount: value, matchedText: m3[0] };
    }
  }

  return {};
}

function extractTime(text: string): { time?: string; matchedText?: string } {
  const norm = stripAccents(text);

  // e.g. "a las 4:30 pm", "a las 4 pm", "4:30 p.m.", "a la 1 pm"
  const m12 = norm.match(
    /\b(?:a\s+las?\s+)?(\d{1,2})(?::(\d{2}))?\s*(a\.?\s*m\.?|p\.?\s*m\.?|de\s+la\s+(?:manana|tarde|noche))\b/i
  );
  if (m12) {
    let hour = Number(m12[1]);
    const minute = Number(m12[2] || '0');
    const suffix = m12[3].replace(/\s|\./g, '');
    if (hour >= 1 && hour <= 12 && minute >= 0 && minute <= 59) {
      const isPm = suffix.includes('pm') || suffix.includes('tarde') || suffix.includes('noche');
      const isAm = suffix.includes('am') || suffix.includes('manana');
      if (isPm && hour < 12) hour += 12;
      if (isAm && hour === 12) hour = 0;
      return { time: `${pad2(hour)}:${pad2(minute)}`, matchedText: m12[0] };
    }
  }

  // e.g. "a las 16:00", "16:30", "08:15"
  const m24 = norm.match(/\b(?:a\s+las?\s+)?([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (m24) {
    return {
      time: `${pad2(Number(m24[1]))}:${pad2(Number(m24[2]))}`,
      matchedText: m24[0],
    };
  }

  // e.g. "a las 4", "a la 1" (bare hour with "a las")
  const mBare = norm.match(/\ba\s+las?\s+(\d{1,2})\b/);
  if (mBare) {
    let hour = Number(mBare[1]);
    if (hour >= 1 && hour <= 23) {
      // Heuristic: hours 1..6 after "a las" usually mean PM unless morning
      if (hour >= 1 && hour <= 6) hour += 12;
      return { time: `${pad2(hour)}:00`, matchedText: mBare[0] };
    }
  }

  // Special phrases
  if (/\bmediodia\b/.test(norm)) return { time: '12:00', matchedText: 'mediodia' };

  return {};
}

function extractDate(
  text: string,
  referenceDate: Date
): { date: string; hasExplicitDate: boolean; matchedText?: string } {
  const today = todayISO(referenceDate);
  const norm = stripAccents(text);

  if (/\banteayer\b/.test(norm)) {
    return { date: addDaysISO(today, -2), hasExplicitDate: true, matchedText: 'anteayer' };
  }
  if (/\bayer\b/.test(norm)) {
    return { date: addDaysISO(today, -1), hasExplicitDate: true, matchedText: 'ayer' };
  }
  if (/\bpasado\s+manana\b/.test(norm)) {
    return { date: addDaysISO(today, 2), hasExplicitDate: true, matchedText: 'pasado mañana' };
  }
  if (/\bmanana\b/.test(norm) && !/\bde\s+la\s+manana\b/.test(norm) && !/\ben\s+la\s+manana\b/.test(norm)) {
    return { date: addDaysISO(today, 1), hasExplicitDate: true, matchedText: 'mañana' };
  }
  if (/\bhoy\b/.test(norm)) {
    return { date: today, hasExplicitDate: true, matchedText: 'hoy' };
  }

  // "en 3 días" / "dentro de 5 dias"
  const inDaysMatch = norm.match(/\b(?:en|dentro\s+de)\s+(\d{1,3})\s+dias?\b/);
  if (inDaysMatch) {
    const days = Number(inDaysMatch[1]);
    if (Number.isFinite(days) && days > 0) {
      return {
        date: addDaysISO(today, days),
        hasExplicitDate: true,
        matchedText: inDaysMatch[0],
      };
    }
  }

  // "15 de enero"
  const monthRegex = new RegExp(
    `\\b(?:el\\s+)?(\\d{1,2})\\s+de\\s+(${Object.keys(MONTH_MAP).join('|')})(?:\\s+(?:de|del)\\s+(\\d{4}))?\\b`
  );
  const mm = norm.match(monthRegex);
  if (mm) {
    const day = Number(mm[1]);
    const month = MONTH_MAP[mm[2]];
    let year = mm[3] ? Number(mm[3]) : referenceDate.getFullYear();
    const candidate = new Date(year, month, day);
    if (!mm[3] && formatISO(candidate) < today) {
      year += 1;
    }
    return {
      date: formatISO(new Date(year, month, day)),
      hasExplicitDate: true,
      matchedText: mm[0],
    };
  }

  // DD/MM or DD/MM/YYYY or DD-MM
  const slashMatch = norm.match(/\b(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?\b/);
  if (slashMatch) {
    const day = Number(slashMatch[1]);
    const month = Number(slashMatch[2]) - 1;
    if (day >= 1 && day <= 31 && month >= 0 && month <= 11) {
      let year = slashMatch[3]
        ? Number(slashMatch[3].length === 2 ? `20${slashMatch[3]}` : slashMatch[3])
        : referenceDate.getFullYear();
      const candidate = new Date(year, month, day);
      if (!slashMatch[3] && formatISO(candidate) < today) {
        year += 1;
      }
      return {
        date: formatISO(new Date(year, month, day)),
        hasExplicitDate: true,
        matchedText: slashMatch[0],
      };
    }
  }

  // "fin de mes"
  if (/\bfin\s+de\s+mes\b/.test(norm)) {
    const endOfMonth = new Date(referenceDate.getFullYear(), referenceDate.getMonth() + 1, 0);
    return {
      date: formatISO(endOfMonth),
      hasExplicitDate: true,
      matchedText: 'fin de mes',
    };
  }

  // Weekday names: "el jueves", "viernes", "proximo lunes"
  const wdMatch = norm.match(
    /\b(?:(?:el|para\s+el|este|proximo)\s+)?(lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/
  );
  if (wdMatch) {
    const targetDay = WEEKDAY_MAP[wdMatch[1]];
    const currentDay = referenceDate.getDay();
    let delta = (targetDay - currentDay + 7) % 7;
    if (delta === 0) delta = 7; // next occurrence
    return {
      date: addDaysISO(today, delta),
      hasExplicitDate: true,
      matchedText: wdMatch[0],
    };
  }

  // Bare day of month: "el 28", "para el 15", "el dia 5" (avoid matching amounts or times)
  const bareDayMatch = norm.match(
    /\b(?:para\s+el|el\s+dia|el)\s+([1-9]|[12]\d|3[01])(?![.,]\d|\s*(?:mil|k|pesos|dolares|euros|soles|cop|usd|mxn|eur|pen|a\.?\s*m|p\.?\s*m|:))\b/
  );
  if (bareDayMatch) {
    const targetDay = Number(bareDayMatch[1]);
    let year = referenceDate.getFullYear();
    let month = referenceDate.getMonth();
    const maxCurrent = new Date(year, month + 1, 0).getDate();
    let candidate = new Date(year, month, Math.min(targetDay, maxCurrent));
    if (formatISO(candidate) < today) {
      month += 1;
      if (month > 11) {
        month = 0;
        year += 1;
      }
      const maxNext = new Date(year, month + 1, 0).getDate();
      candidate = new Date(year, month, Math.min(targetDay, maxNext));
    }
    return {
      date: formatISO(candidate),
      hasExplicitDate: true,
      matchedText: bareDayMatch[0],
    };
  }

  return { date: today, hasExplicitDate: false };
}

function detectUrgency(
  text: string,
  resolvedDate: string,
  todayIso: string,
  hasExplicitDate: boolean
): UrgencyLevel {
  const norm = stripAccents(text);
  if (
    /\b(puede\s+esperar|sin\s+afan|sin\s+prisa|cuando\s+pueda|no\s+es\s+urgente)\b/.test(norm)
  ) {
    return 'normal';
  }
  if (
    /\b(urgente|hoy\s+si\s+o\s+si|prioridad|importante|asap|impostergable|ahora\s+mismo|inmediato)\b/.test(
      norm
    )
  ) {
    return 'high';
  }
  // Anything scheduled for today or given an explicit target date is automatically "Hoy sí o sí" on its day
  if (resolvedDate === todayIso || hasExplicitDate) {
    return 'high';
  }
  return 'normal';
}

function stripTrailingDatePhrase(title: string): string {
  const cleaned = title
    .replace(
      /\s+(?:(?:para\s+el|el\s+d[ií]a|el)\s+(?:[1-9]|[12]\d|3[01])|para\s+hoy|para\s+mañana|para\s+manana|para\s+pasado\s+mañana|para\s+pasado\s+manana|fin\s+de\s+mes|hoy|mañana|manana|pasado\s+mañana|pasado\s+manana)$/i,
      ''
    )
    .replace(/[\s,;-]+$/, '')
    .trim();
  if (cleaned.length >= 4) {
    return `${cleaned.charAt(0).toUpperCase()}${cleaned.slice(1)}`;
  }
  return title;
}

function matchCategoryScore<T extends { id: string; name: string; keywords: string[] }>(
  norm: string,
  cat: T
): number {
  let score = 0;
  const nameNorm = stripAccents(cat.name);
  if (nameNorm && norm.includes(nameNorm)) score += 3;

  for (const kw of cat.keywords) {
    const kwNorm = stripAccents(kw.trim());
    if (!kwNorm) continue;
    if (norm.includes(kwNorm)) {
      score += kwNorm.length >= 5 ? 2 : 1;
    }
  }
  return score;
}

function matchCategoryId<T extends { id: string; name: string; keywords: string[] }>(
  text: string,
  categories: T[],
  fallbackId: string
): string {
  const norm = stripAccents(text);
  let bestId = fallbackId;
  let bestScore = 0;

  for (const cat of categories) {
    const score = matchCategoryScore(norm, cat);
    if (score > bestScore) {
      bestScore = score;
      bestId = cat.id;
    }
  }

  return bestId;
}

/**
 * Picks the smartest default category for a given target module so incoming money
 * never accidentally falls back to "Servicios" and generic expenses fall back to "Otros".
 */
export function pickDefaultCategoryForModule(
  module: CaptureTargetModule,
  rawText: string,
  taskCategories: TaskCategory[],
  expenseCategories: ExpenseCategory[]
): string {
  if (module === 'task' || module === 'event') {
    const fallback =
      taskCategories.find((c) => c.id === 'personal')?.id ??
      taskCategories[0]?.id ??
      'personal';
    return matchCategoryId(rawText, taskCategories, fallback);
  }

  if (module === 'owed_to_me') {
    return (
      expenseCategories.find(
        (c) => c.id === 'ingresos' || stripAccents(c.name).includes('ingreso')
      )?.id ??
      expenseCategories[0]?.id ??
      'ingresos'
    );
  }

  if (module === 'i_owe') {
    return (
      expenseCategories.find(
        (c) => c.id === 'deudas' || stripAccents(c.name).includes('deuda')
      )?.id ??
      expenseCategories[0]?.id ??
      'deudas'
    );
  }

  if (module === 'income') {
    const incomeCat = expenseCategories.find(
      (c) => c.id === 'ingresos' || stripAccents(c.name).includes('ingreso')
    );
    const fallback = incomeCat?.id ?? expenseCategories[0]?.id ?? 'ingresos';
    const norm = stripAccents(rawText);
    const incomeScore = incomeCat ? matchCategoryScore(norm, incomeCat) : 0;
    let bestId = fallback;
    let bestScore = incomeScore;

    for (const cat of expenseCategories) {
      if (cat.id === incomeCat?.id || cat.id === 'servicios') continue;
      const score = matchCategoryScore(norm, cat);
      if (score > bestScore && score >= 3) {
        bestScore = score;
        bestId = cat.id;
      }
    }
    return bestId;
  }

  if (module === 'bill') {
    const fallback =
      expenseCategories.find((c) => c.id === 'servicios')?.id ??
      expenseCategories[0]?.id ??
      'servicios';
    return matchCategoryId(rawText, expenseCategories, fallback);
  }

  // expense / wishlist
  const fallback =
    expenseCategories.find((c) => c.id === 'otros_fin')?.id ??
    expenseCategories.find((c) => stripAccents(c.name).includes('otro'))?.id ??
    expenseCategories[0]?.id ??
    'otros_fin';
  return matchCategoryId(rawText, expenseCategories, fallback);
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function cleanTitle(raw: string, amountText?: string): string {
  let title = raw.trim();
  if (amountText) {
    const escapedAmt = escapeRegExp(amountText);
    // Remove amount along with directly attached monetary article/preposition (e.g. "los 100.000", "por $45.000")
    const attachedRe = new RegExp(
      `\\b(?:por|de|en|los|las|el|la|un|una|unos|unas)?\\s*${escapedAmt}`,
      'i'
    );
    if (attachedRe.test(title)) {
      const stripped = title.replace(attachedRe, ' ').replace(/\s{2,}/g, ' ').trim();
      title = stripped.length >= 3 ? stripped : title.replace(amountText, '').trim();
    } else {
      title = title.replace(amountText, '').trim();
    }
  }

  // Remove leading filler phrases
  title = title
    .replace(/^(recordar|no\s+olvidar|pendiente|tengo\s+que|debo\s+hacer)\s+/i, '')
    .replace(/^(hoy\s+s[ií]\s+o\s+s[ií]|urgente)\s*[:,-]?\s*/i, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s:,-]+|[\s:,-]+$/g, '')
    .replace(/\s+(?:los|las|el|la|un|una|unos|unas|por|de|en|a|con)$/i, '')
    .trim();

  if (!title) title = raw.trim();
  return `${title.charAt(0).toUpperCase()}${title.slice(1)}`;
}

function stripDateTimeForEventTitle(title: string): string {
  const cleaned = title
    .replace(/\b(?:a\s+las?\s+)?\d{1,2}(?::\d{2})?\s*(?:a\.?\s*m\.?|p\.?\s*m\.?|de\s+la\s+(?:mañana|manana|tarde|noche))\b/gi, '')
    .replace(/\b(?:a\s+las?\s+)?(?:[01]?\d|2[0-3]):[0-5]\d\b/gi, '')
    .replace(/\ba\s+las?\s+\d{1,2}\b/gi, '')
    .replace(/\b(?:(?:para\s+el|el|este|pr[oó]ximo)\s+)?(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)\b/gi, '')
    .replace(/\b(?:pasado\s+mañana|mañana|hoy)\b/gi, '')
    .replace(/\b(?:el\s+)?\d{1,2}\s+de\s+(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)(?:\s+(?:de|del)\s+\d{4})?\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/[\s,;-]+$/, '')
    .trim();
  return cleaned.length >= 2 ? `${cleaned.charAt(0).toUpperCase()}${cleaned.slice(1)}` : title;
}

function classifyChunk(
  chunk: string,
  hasAmount: boolean,
  hasTime: boolean,
  hasExplicitDate: boolean
): { module: CaptureTargetModule; confidence: 'alta' | 'media'; reason: string } {
  const norm = stripAccents(chunk);

  // Directionality guards so obligations ("me toca pagar") and charges ("me costó") are never misread as income
  const outgoingObligationGuard =
    /\b(me\s+(?:toca|falta|corresponde|quedo\s+faltando)\s+(?:pagar|abonar|transferir|consignar|cancelar)|(?:tengo|hay)\s+que\s+(?:pagar|abonar|transferir|consignar))\b/.test(
      norm
    );
  const outgoingMeChargeGuard =
    /\bme\s+(?:costo|costaron|cobraron|cobro|salio|salieron|gaste|descontaron|desconto|debitaron|debito|quitaron|quito|cargaron|cargo)\b/.test(
      norm
    );

  // 1. Incoming money / Income (direction-aware & tense-aware)
  const explicitIncomeCue =
    /\b(sueldo|nomina|salario|quincena|prima|liquidacion|honorarios|ingreso|ingresos|cobre|recibi|reembolso|propina|comision|bono|vendi|gane|me\s+gane|entro\s+plata|entro\s+dinero|pago\s+recibido|abono\s+recibido|devolucion\s+de\s+dinero)\b/.test(
      norm
    );

  const incomingVerbPhrase =
    /\b(?:me|nos)\s+(?:(?:ya|hoy|ayer|anteayer|por\s+fin|recien|al\s+fin|siempre|tambien|tampoco|lo|la|los|las)\s+)*(?:(?:acaba|acaban|acabo|acabaron|habia|habian|ha|han|termino|terminaron|volvio|volvieron|fue|fueron)\s+(?:de|a)\s+)?(?:pagar|pago|pagaron|pagado|transferir|transfirio|transfirieron|transferido|consignar|consigno|consignaron|consignado|devolver|devolvio|devolvieron|devuelto|dar|dio|dieron|depositar|deposito|depositaron|depositado|girar|giro|giraron|abonar|abono|abonaron|pasar|paso|pasaron|mandar|mando|mandaron|enviar|envio|enviaron|llegar|llego|llegaron|entrar|entro|entraron|regalar|regalo|regalaron|saldar|saldo|saldaron|reembolsar|reembolso|reembolsaron)\b/.test(
      norm
    );

  if (!outgoingObligationGuard && !outgoingMeChargeGuard && (explicitIncomeCue || incomingVerbPhrase)) {
    return {
      module: 'income',
      confidence: 'alta',
      reason: 'Detecté dinero que recibiste',
    };
  }

  // 1b. "Me deben" (owed to me)
  if (
    /\b(?:me|nos)\s+(?:debe|deben|quedo\s+debiendo|quedaron\s+debiendo)\b/.test(norm) ||
    /\b(?:le|les)\s+preste\b/.test(norm) ||
    /\bpreste\s+(?:\$?\d|plata|dinero)\b/.test(norm)
  ) {
    return {
      module: 'owed_to_me',
      confidence: 'alta',
      reason: 'Detecté dinero que te deben',
    };
  }

  // 1c. "Yo debo" (money I owe to someone, store, bank, or installment)
  const hasHouseholdServiceWord =
    /\b(agua|luz|energia|gas|internet|wifi|arriendo|alquiler|recibo|factura|acueducto|administracion)\b/.test(
      norm
    );
  if (
    /\b(?:le|les)\s+debo\b/.test(norm) ||
    /\bdebo\s+(?:a\s+|al\s+|\$|\d)/.test(norm) ||
    /\b(?:me|nos)\s+(?:fiaron|fio|presto|prestaron)\b/.test(norm) ||
    /\bdeuda\s+(?:con|a)\b/.test(norm) ||
    (/\bcuotas?\b/.test(norm) && !hasHouseholdServiceWord)
  ) {
    return {
      module: 'i_owe',
      confidence: 'alta',
      reason: 'Detecté deuda o cuota por pagar',
    };
  }

  // 2. Wishlist / Future purchase
  if (
    /\b(quiero\s+comprar|me\s+gustaria\s+comprar|me\s+gustaria\s+tener|lista\s+de\s+deseos|deseo\s+comprar|algun\s+dia|para\s+comprar\s+despues|para\s+comprar\s+luego|comprar\s+a\s+futuro|antojo)\b/.test(
      norm
    )
  ) {
    return { module: 'wishlist', confidence: 'alta', reason: 'Detecté compra futura / deseo' };
  }

  // 3. Calendar event (explicit time or strong appointment keywords)
  const strongEventWord =
    /\b(reunion|cita|entrega|llamada|cumpleanos|entrevista|consulta|clase|evento|cena\s+con|almuerzo\s+con|turno|videollamada|zoom|meet|medico|odontologo|veterinario)\b/.test(
      norm
    );
  if (hasTime || (strongEventWord && hasExplicitDate) || strongEventWord) {
    return {
      module: 'event',
      confidence: hasTime || hasExplicitDate ? 'alta' : 'media',
      reason: hasTime ? 'Tiene hora exacta' : 'Detecté cita o compromiso',
    };
  }

  // 4. Completed past outgoing expense (BEFORE pending bill so "ya pagué el agua" -> expense)
  const pastSpendVerb =
    outgoingMeChargeGuard ||
    /\b(?:acabo|acabe|recien)\s+de\s+(?:pagar|comprar|gastar|transferir|consignar|abonar|enviar|pedir)\b/.test(
      norm
    ) ||
    /\bya\s+pague\b/.test(norm) ||
    /\b(pague|gaste|compre|transferi|consigne|deposite|envie|mande|pase|facture|almorce|cene|desayune|tanquee)\b/.test(
      norm
    ) ||
    /\ble\s+(?:pague|di|pase|mande|envie|transferi|consigne|abone)\b/.test(norm);

  if (pastSpendVerb) {
    return {
      module: 'expense',
      confidence: hasAmount ? 'alta' : 'media',
      reason: 'Gasto o pago ya realizado',
    };
  }

  // 5. Bills / Pending obligations
  if (
    outgoingObligationGuard ||
    /\b(pagar|recibo|factura|arriendo|alquiler|deuda|cuota|tarjeta\s+de\s+credito|servicios|predial|administracion|plan\s+celular|seguro|abonar)\b/.test(
      norm
    ) ||
    /\b(le\s+debo|debo\s+(?:a|el|la|los|las|un|una|\$|\d))\b/.test(norm)
  ) {
    return { module: 'bill', confidence: 'alta', reason: 'Detecté pago o recibo pendiente' };
  }

  // 6. Standalone money amount (without "comprar" chore feel)
  if (hasAmount && !/\b(comprar)\b/.test(norm)) {
    return { module: 'expense', confidence: 'media', reason: 'Tiene monto de dinero' };
  }

  // 7. Default action -> Task
  return {
    module: 'task',
    confidence: 'alta',
    reason: 'Acción o pendiente del día',
  };
}

function capitalizeFirst(str: string): string {
  const s = str.trim();
  if (!s) return s;
  return `${s.charAt(0).toUpperCase()}${s.slice(1)}`;
}

function cleanDebtPersonName(raw: string): string {
  return capitalizeFirst(
    raw
      .replace(/^(?:el|la|los|las|un|una|mi|mis|don|doña|dona)\s+/i, (m) =>
        /^(?:don|doña|dona)\s+/i.test(m) ? m : ''
      )
      .replace(/[\s,;:.-]+$/g, '')
      .replace(/^[\s,;:.-]+/g, '')
      .trim()
  );
}

function extractDebtMeta(
  rawText: string,
  module: 'owed_to_me' | 'i_owe',
  amountMatchedText: string | undefined,
  referenceDate: Date
): {
  personName: string;
  sinceDate: string;
  dueDate?: string;
  reason?: string;
  title: string;
} {
  const today = todayISO(referenceDate);
  let working = rawText.trim();
  if (amountMatchedText) {
    working = working.replace(amountMatchedText, ' ').replace(/\s{2,}/g, ' ').trim();
  }

  // 1. Separate "desde <fecha>" (sinceDate) from any remaining date phrase (dueDate)
  let sinceDate = today;
  let dueDate: string | undefined;
  const desdeRe =
    /\bdesde\s+(anteayer|ayer|hoy|ma[ñn]ana|pasado\s+ma[ñn]ana|(?:el\s+)?(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)|(?:el\s+)?\d{1,2}\s+de\s+[a-záéíóú]+|\d{1,2}[\/\-]\d{1,2}(?:[\/\-]\d{2,4})?|(?:el\s+(?:d[ií]a\s+)?)?\d{1,2})\b/i;
  const desdeMatch = working.match(desdeRe);
  if (desdeMatch) {
    const parsedSince = extractDate(desdeMatch[1], referenceDate);
    if (parsedSince.hasExplicitDate) {
      sinceDate = parsedSince.date;
    }
    working = working.replace(desdeMatch[0], ' ').replace(/\s{2,}/g, ' ').trim();
  } else if (/\b(ayer|anteayer)\b/i.test(working)) {
    const pastMatch = working.match(/\b(anteayer|ayer)\b/i);
    if (pastMatch) {
      const parsedSince = extractDate(pastMatch[1], referenceDate);
      if (parsedSince.hasExplicitDate) sinceDate = parsedSince.date;
      working = working.replace(pastMatch[0], ' ').replace(/\s{2,}/g, ' ').trim();
    }
  }

  const remainingDate = extractDate(working, referenceDate);
  if (remainingDate.hasExplicitDate) {
    dueDate = remainingDate.date;
    if (remainingDate.matchedText) {
      const normRem = stripAccents(working);
      const pos = normRem.indexOf(stripAccents(remainingDate.matchedText));
      if (pos >= 0) {
        working = `${working.slice(0, pos)} ${working.slice(pos + remainingDate.matchedText.length)}`
          .replace(/\s{2,}/g, ' ')
          .trim();
      }
    }
  }

  // 2. Extract reason after "por ..."
  let reason: string | undefined;
  const porMatch = working.match(/\bpor\s+(.+)$/i);
  if (porMatch) {
    const rawReason = porMatch[1]
      .replace(/\b(?:para\s+el|el\s+d[ií]a|desde)\b.*$/i, '')
      .replace(/[\s,;:.-]+$/g, '')
      .trim();
    if (rawReason.length >= 2) {
      reason = capitalizeFirst(rawReason);
    }
    working = working.slice(0, porMatch.index).trim();
  }

  // 3. Extract person/entity name
  let personName = '';
  if (module === 'owed_to_me') {
    const beforeMeDebe = working.match(/^(.+?)\s+(?:me|nos)\s+(?:debe|deben|qued[oó]\s+debiendo|quedaron\s+debiendo)\b/i);
    if (beforeMeDebe) {
      personName = cleanDebtPersonName(beforeMeDebe[1]);
    }
    if (!personName) {
      const afterMeDebe = working.match(/\b(?:me|nos)\s+(?:debe|deben)\s+([^,.;]+?)(?:\s+(?:para|el|desde|por)\b|$)/i);
      if (afterMeDebe) personName = cleanDebtPersonName(afterMeDebe[1]);
    }
    if (!personName) {
      const afterPreste = working.match(/\b(?:le|les)?\s*prest[eé]\s+(?:.*\s+)?a\s+([^,.;]+?)(?:\s+(?:para|el|desde|por)\b|$)/i);
      if (afterPreste) personName = cleanDebtPersonName(afterPreste[1]);
    }
    if (!personName) {
      personName = 'Persona';
    }
  } else {
    const afterA = working.match(
      /\b(?:a|al|con)\s+([a-záéíóúüñA-ZÁÉÍÓÚÜÑ0-9]+(?:\s+[a-záéíóúüñA-ZÁÉÍÓÚÜÑ0-9]+){0,2})/i
    );
    const afterCuotaDe = working.match(
      /\bcuotas?\s+(?:de\s+la|del|de)\s+([a-záéíóúüñA-ZÁÉÍÓÚÜÑ0-9]+(?:\s+[a-záéíóúüñA-ZÁÉÍÓÚÜÑ0-9]+){0,2})/i
    );
    const afterEn = working.match(
      /\b(?:me|nos)\s+fi(?:aron|[oó])\s+(?:.*\s+)?en\s+(?:la|el|los|las)?\s*([a-záéíóúüñA-ZÁÉÍÓÚÜÑ0-9]+(?:\s+[a-záéíóúüñA-ZÁÉÍÓÚÜÑ0-9]+){0,2})/i
    );
    const stopTailRe = /\s+(?:desde|por|para|hoy|ma[ñn]ana|ayer|el|la|en)\b.*$/i;

    const rawCandidate = afterA?.[1] ?? afterCuotaDe?.[1] ?? afterEn?.[1] ?? '';
    const trimmedCandidate = rawCandidate.replace(stopTailRe, '').trim();
    if (trimmedCandidate) {
      personName = cleanDebtPersonName(trimmedCandidate);
    } else if (/\bcuotas?\b/i.test(rawText)) {
      personName = 'Cuota';
    } else {
      personName = 'Deuda';
    }

    if (!reason && /\bcuotas?\b/i.test(rawText)) {
      reason = 'Cuota';
    }
  }

  const title =
    reason && stripAccents(reason) !== stripAccents(personName)
      ? `${personName} · ${reason}`
      : personName;

  return { personName, sinceDate, dueDate, reason, title };
}

export function parseQuickCapture(
  input: string,
  taskCategories: TaskCategory[],
  expenseCategories: ExpenseCategory[],
  referenceDate: Date = new Date()
): ParsedCaptureItem[] {
  const chunks = splitQuickCaptureText(input);

  const todayIso = todayISO(referenceDate);

  return chunks.map((rawText, idx) => {
    const amountInfo = extractAmount(rawText);
    const timeInfo = extractTime(rawText);
    const dateInfo = extractDate(rawText, referenceDate);
    const urgency = detectUrgency(rawText, dateInfo.date, todayIso, dateInfo.hasExplicitDate);
    const classification = classifyChunk(
      rawText,
      amountInfo.amount !== undefined,
      timeInfo.time !== undefined,
      dateInfo.hasExplicitDate
    );

    const categoryId = pickDefaultCategoryForModule(
      classification.module,
      rawText,
      taskCategories,
      expenseCategories
    );

    if (classification.module === 'owed_to_me' || classification.module === 'i_owe') {
      const debtMeta = extractDebtMeta(
        rawText,
        classification.module,
        amountInfo.matchedText,
        referenceDate
      );
      return {
        id: makeId(idx),
        rawText,
        title: debtMeta.title,
        module: classification.module,
        categoryId,
        amount: amountInfo.amount,
        date: debtMeta.dueDate ?? debtMeta.sinceDate ?? dateInfo.date,
        time: timeInfo.time,
        urgency: debtMeta.dueDate && debtMeta.dueDate <= todayIso ? 'high' : urgency,
        confidence: classification.confidence,
        reason: classification.reason,
        debtMeta: {
          personName: debtMeta.personName,
          sinceDate: debtMeta.sinceDate,
          dueDate: debtMeta.dueDate,
          reason: debtMeta.reason,
        },
      };
    }

    let title = cleanTitle(rawText, amountInfo.matchedText);
    if (classification.module === 'event') {
      title = stripDateTimeForEventTitle(title);
    } else if (classification.module === 'task' || classification.module === 'bill') {
      title = stripTrailingDatePhrase(title);
    }

    return {
      id: makeId(idx),
      rawText,
      title,
      module: classification.module,
      categoryId,
      amount: amountInfo.amount,
      date: dateInfo.date,
      time: timeInfo.time,
      urgency,
      confidence: classification.confidence,
      reason: classification.reason,
    };
  });
}
