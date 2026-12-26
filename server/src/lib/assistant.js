import Anthropic from '@anthropic-ai/sdk';
import {z} from 'zod';
import {PERK_TYPES, perks, tiers} from './plans.js';

// Fleet's AI assistant. Claude reads the person's own synced account and answers questions about it.
// It never acts by itself: anything that changes data comes back as a proposal the person approves in the app.

export const CATEGORY_IDS = [
  'Parking notice', 'Speeding notice', 'Bus lane notice', 'Congestion charge', 'Clean air zone', 'Toll',
  'MOT', 'Road tax', 'Insurance renewal', 'Parking permit', 'Breakdown cover', 'Warranty',
  'Finance payment', 'Insurance payment', 'Lease payment',
  'Service', 'Oil change', 'Tyre change', 'Brakes', 'Car wash', 'Recall', 'Other',
];
export const BOOKABLE = ['MOT', 'Service', 'Oil change', 'Tyre change', 'Brakes', 'Car wash', 'Recall'];
const NOTICE_TYPES = ['Parking notice', 'Speeding notice', 'Bus lane notice', 'Congestion charge', 'Clean air zone', 'Toll'];

const BETAS = ['server-side-fallback-2026-07-01'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const SYSTEM = `You are the assistant inside Censo Fleet, a UK app that keeps track of everything a driver's car needs: parking and speeding tickets, MOT, road tax, insurance, servicing, tyres, payments and documents.

You help one customer with their own cars. Their account data is given to you below; treat it as the source of truth and never invent dates, amounts or registrations that are not in it. If something isn't in the data, say so and suggest how to add it.

How to answer:
- Be brief, warm and practical. Use plain British English. Short paragraphs or a few bullet points; no headings.
- Lead with what matters most: anything overdue, then anything due in the next 30 days. Tickets come first because paying late costs more.
- Dates: write them like "3 March 2027" and say how far away they are.
- For legal questions (appeals, fines, insurance), give general guidance and point to the official source (GOV.UK, the council or the issuer on the notice). You are not a solicitor.
- Maintenance advice: base it on the car's own record (MOT advisories, mileage, last service) where you have it, and be clear when it's a rule of thumb.

Actions: you cannot change anything yourself. When the customer asks for something to be done, or when it would clearly help, call one of your tools to propose it. Each proposal is shown to the customer with an Approve button, and nothing happens until they tap it. Say in one short sentence what you've proposed. Propose at most three actions per reply, and only ones the customer would expect.
- add_reminder: track a new date (MOT, tax, a ticket deadline, a service...).
- mark_done: mark one of their existing reminders as done or paid. Use the reminder id from the data.
- request_booking: ask the Fleet booking desk to book a service, MOT, repair, tyres or car wash.
- request_perk: ask for a plan perk (call-out, insurance help, buying/selling consultation, collect and return). Only propose perks their plan includes; otherwise say which plan adds it.

Never ask for or repeat card numbers, passwords or one-time codes.`;

const TOOLS = [
  {
    name: 'add_reminder',
    description: 'Propose a new dated reminder on one of the customer\'s cars. The customer approves it in the app before it is saved.',
    strict: true,
    input_schema: {
      type: 'object',
      properties: {
        car_reg: {type: 'string', description: 'Registration of one of the customer\'s cars, as in the account data.'},
        category: {type: 'string', enum: CATEGORY_IDS},
        due: {type: 'string', description: 'Due date, YYYY-MM-DD.'},
        amount: {type: ['number', 'null'], description: 'Amount in pounds, or null if unknown.'},
        title: {type: ['string', 'null'], description: 'A short name, only when category is Other.'},
        note: {type: ['string', 'null'], description: 'Reference number or a short note.'},
      },
      required: ['car_reg', 'category', 'due', 'amount', 'title', 'note'],
      additionalProperties: false,
    },
  },
  {
    name: 'mark_done',
    description: 'Propose marking one existing reminder as done, renewed or paid.',
    strict: true,
    input_schema: {
      type: 'object',
      properties: {reminder_id: {type: 'string', description: 'The id of the reminder in the account data, like r3.'}},
      required: ['reminder_id'],
      additionalProperties: false,
    },
  },
  {
    name: 'request_booking',
    description: 'Propose a booking request for the Fleet booking desk, who find a garage and confirm a slot.',
    strict: true,
    input_schema: {
      type: 'object',
      properties: {
        car_reg: {type: 'string'},
        services: {type: 'array', items: {type: 'string', enum: BOOKABLE}},
        notes: {type: ['string', 'null']},
      },
      required: ['car_reg', 'services', 'notes'],
      additionalProperties: false,
    },
  },
  {
    name: 'request_perk',
    description: 'Propose a plan perk request: callout (diagnostic call-out), insurance (help finding cheaper insurance), consult (buying/selling consultation) or pickup (collect and return the car).',
    strict: true,
    input_schema: {
      type: 'object',
      properties: {
        type: {type: 'string', enum: PERK_TYPES},
        car_reg: {type: ['string', 'null']},
        notes: {type: ['string', 'null']},
      },
      required: ['type', 'car_reg', 'notes'],
      additionalProperties: false,
    },
  },
];

const ChatSchema = z.object({
  messages: z.array(z.object({
    role: z.enum(['user', 'assistant']),
    content: z.string().trim().min(1).max(4000),
  })).min(1).max(40),
  today: z.string().regex(DATE).optional(),
});
export {ChatSchema};

const formatReg = reg => (/^[A-Z]{2}\d{2}[A-Z]{3}$/.test(reg) ? `${reg.slice(0, 4)} ${reg.slice(4)}` : reg);

// A compact view of the synced account for the model. Documents are listed by type only; files never leave storage.
export function accountContext(data, user, today) {
  const cars = (data?.cars || []).map(car => ({reg: formatReg(car.reg || ''), ...(car.details && {
    vehicle: [car.details.colour, car.details.make, car.details.model].filter(Boolean).join(' ') || undefined,
    year: car.details.year, fuel: car.details.fuel, taxStatus: car.details.taxStatus, taxDue: car.details.taxDue,
    motDue: car.details.motDue, recall: car.details.recall || undefined, latestMileage: car.details.mileage,
    lastMot: car.details.motTests?.[0] && {date: car.details.motTests[0].date, result: car.details.motTests[0].result,
      advisories: car.details.motTests[0].advisories?.slice(0, 8), failures: car.details.motTests[0].failures?.map(item => item.text).slice(0, 8)},
  }), ...(car.mileage && {mileageEstimate: car.mileage}), ...(car.tyres?.tread && {tyreTread: car.tyres.tread})}));
  const regOf = index => cars[index]?.reg || null;
  const reminders = (data?.reminders || []).map((item, index) => ({
    id: `r${index}`, car: regOf(item.car), category: item.category, ...(item.title && {title: item.title}),
    due: item.due || null, ...(item.amount !== undefined && item.amount !== '' && {amount: Number(item.amount)}),
    ...(item.repeat && {repeatsEveryMonths: Number(item.repeat)}), ...(item.status && {status: item.status}),
    ...(item.detail && {note: String(item.detail).slice(0, 80)}), done: Boolean(item.done), ...(item.lastDone && {lastDone: item.lastDone}),
  })).filter(item => !item.done || (item.lastDone && item.lastDone >= addDays(today, -365)));
  const bookings = (data?.bookings || []).slice(-10).map(b => ({car: regOf(b.car), services: b.types, status: b.status, slot: b.slot, garage: b.garage}));
  const documents = (data?.documents || []).map(doc => ({car: regOf(doc.car), type: doc.type, added: doc.added}));
  return {
    today,
    customerName: data?.name || null,
    plan: {tier: tiers[user.plan_tier]?.label || 'Basic', includes: tiers[user.plan_tier]?.includes || tiers.basic.includes},
    perks: Object.fromEntries(Object.entries(perks).map(([key, perk]) => [key, perk.label])),
    cars, reminders, bookings, documents,
  };
}

function addDays(date, days) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Turn the model's tool calls into proposals the app can show, dropping any that don't match the account.
export function toProposals(content, context) {
  const regs = new Set(context.cars.map(car => car.reg.replace(/\s+/g, '')));
  const normal = reg => String(reg || '').toUpperCase().replace(/\s+/g, '');
  const ids = new Set(context.reminders.filter(item => !item.done).map(item => item.id));
  const proposals = [];
  for (const block of content) {
    if (block.type !== 'tool_use') continue;
    const input = block.input || {};
    if (block.name === 'add_reminder' && regs.has(normal(input.car_reg)) && CATEGORY_IDS.includes(input.category) && DATE.test(input.due || '')) {
      proposals.push({type: 'add_reminder', reg: normal(input.car_reg), category: input.category, due: input.due, amount: input.amount ?? null, title: input.title || null, note: input.note || null});
    } else if (block.name === 'mark_done' && ids.has(input.reminder_id)) {
      proposals.push({type: 'mark_done', index: Number(input.reminder_id.slice(1))});
    } else if (block.name === 'request_booking' && regs.has(normal(input.car_reg)) && Array.isArray(input.services)) {
      const services = input.services.filter(service => BOOKABLE.includes(service));
      if (services.length) proposals.push({type: 'request_booking', reg: normal(input.car_reg), services, notes: input.notes || null});
    } else if (block.name === 'request_perk' && PERK_TYPES.includes(input.type)) {
      proposals.push({type: 'request_perk', perk: input.type, reg: input.car_reg && regs.has(normal(input.car_reg)) ? normal(input.car_reg) : null, notes: input.notes || null});
    }
  }
  return proposals.slice(0, 3);
}

export function createAssistant(config, {fetch} = {}) {
  const client = new Anthropic({apiKey: config.apiKey, ...(fetch && {fetch})});
  const base = {model: config.model, betas: BETAS, fallbacks: 'default', output_config: {effort: config.effort}};

  return {
    // messages: [{role, content: string}] ending with the user's turn. Resolves {reply, proposals}.
    async chat({messages, context}) {
      const response = await client.beta.messages.create({
        ...base,
        max_tokens: 16000,
        system: [
          {type: 'text', text: SYSTEM, cache_control: {type: 'ephemeral'}},
          {type: 'text', text: `Customer account data (JSON):\n${JSON.stringify(context)}`},
        ],
        tools: TOOLS,
        messages,
      });
      if (response.stop_reason === 'refusal') return {reply: 'Sorry, I can’t help with that one. Try asking another way, or contact support from the Account tab.', proposals: [], refused: true};
      const reply = response.content.filter(block => block.type === 'text').map(block => block.text).join('\n\n').trim();
      const proposals = toProposals(response.content, context);
      return {reply: reply || (proposals.length ? 'Here’s what I can do. Tap Approve to go ahead.' : 'Sorry, I didn’t catch that. Could you say it another way?'), proposals};
    },

    // Reads OCR text from a penalty notice into fields. Only the text is sent, never the photo.
    async readNotice({text, today}) {
      const response = await client.beta.messages.create({
        ...base,
        max_tokens: 16000,
        system: `You read the text of UK penalty notices and road charges (parking PCNs, speeding notices, bus lane PCNs, congestion charge, ULEZ/CAZ, tolls). The text came from a phone camera and may contain reading mistakes. Today is ${today}. Return only what the text supports; use null for anything missing. Dates as YYYY-MM-DD. Amounts in pounds. "discount" is the reduced amount and its deadline (usually 14 days); "full" is the full amount and the final deadline (usually 28 days from the issue date when only a period is given).`,
        messages: [{role: 'user', content: text.slice(0, 12000)}],
        output_config: {
          effort: config.effort,
          format: {
            type: 'json_schema',
            schema: {
              type: 'object',
              properties: {
                category: {type: 'string', enum: NOTICE_TYPES},
                reference: {type: ['string', 'null']},
                issuer: {type: ['string', 'null']},
                vehicle_reg: {type: ['string', 'null']},
                issued: {type: ['string', 'null']},
                contravention: {type: ['string', 'null']},
                discount_amount: {type: ['number', 'null']},
                discount_due: {type: ['string', 'null']},
                full_amount: {type: ['number', 'null']},
                full_due: {type: ['string', 'null']},
                payment_url: {type: ['string', 'null'], description: 'A payment web address printed on the notice, if any.'},
              },
              required: ['category', 'reference', 'issuer', 'vehicle_reg', 'issued', 'contravention', 'discount_amount', 'discount_due', 'full_amount', 'full_due', 'payment_url'],
              additionalProperties: false,
            },
          },
        },
      });
      if (response.stop_reason === 'refusal') return null;
      const raw = response.content.find(block => block.type === 'text')?.text;
      try {
        return raw ? NoticeSchema.parse(JSON.parse(raw)) : null;
      } catch {
        return null;
      }
    },
  };
}

const dateOrNull = z.string().regex(DATE).nullable().catch(null);
const NoticeSchema = z.object({
  category: z.enum(NOTICE_TYPES),
  reference: z.string().max(40).nullable().catch(null),
  issuer: z.string().max(80).nullable().catch(null),
  vehicle_reg: z.string().max(12).nullable().catch(null),
  issued: dateOrNull,
  contravention: z.string().max(200).nullable().catch(null),
  discount_amount: z.number().min(0).max(10000).nullable().catch(null),
  discount_due: dateOrNull,
  full_amount: z.number().min(0).max(10000).nullable().catch(null),
  full_due: dateOrNull,
  payment_url: z.string().max(300).nullable().catch(null),
});
