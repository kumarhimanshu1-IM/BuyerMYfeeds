import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { MapPin, Star, ShieldCheck, Check, Phone, MessageSquare, TrendingUp, ChevronRight, X, Package } from 'lucide-react';
import type { SellerCard, SellerProduct } from './SearchModal';
import {
  PAYMENT_PROTECTION_PHONE_PARAM,
  PAYMENT_PROTECTION_URL,
  buildSpecView,
  formatBuyersServed,
  normalisePns,
  sameValue,
} from './SellerCardV2';

// Seller card v3 (?card=v3): no product images. The product data is used to show why this seller
// fits this buyer, mobile first:
//   seller facts -> best-matching product (name, requirement-fit chips, price, catalog depth) ->
//   social proof -> CTAs (the price enquiry is for that product)
interface SellerCardV3Props {
  seller: SellerCard;
  ribbon?: string;
  ribbonTone?: 'amber' | 'teal' | 'slate';
}

type Buyer = { question: string; answer: string }[];

const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, '');
const priceNum = (p: string) => Number(p.replace(/[^\d.]/g, '')) || 0;
// Compact Indian-style amount for tight rows: 20000 -> ₹20K, 1500000 -> ₹15L, 25000000 -> ₹2.5Cr
const short = (n: number) => {
  const f = (v: number) => String(Math.round(v * 10) / 10);
  if (n >= 1e7) return `₹${f(n / 1e7)}Cr`;
  if (n >= 1e5) return `₹${f(n / 1e5)}L`;
  if (n >= 1e3) return `₹${f(n / 1e3)}K`;
  return `₹${Math.round(n)}`;
};
const inr = (n: number) => `₹ ${Math.round(n).toLocaleString('en-IN')}`;

interface Fit { label: string; question: string; ok: boolean; }

// For each spec the buyer filled: does this product cover it? (matched by spec name, else by value)
function fitFor(specs: Record<string, string> | undefined, buyer: Buyer | undefined): Fit[] {
  const entries = Object.entries(specs ?? {});
  const used = new Set<string>();
  const covers = (value: string, answer: string) => value.split(';').some(t => sameValue(t, answer));
  const out: Fit[] = [];
  for (const b of buyer ?? []) {
    const nq = norm(b.question);
    const byKey = entries.find(([k]) => { const nk = norm(k); return !used.has(k) && !!nq && !!nk && (nq === nk || nq.includes(nk) || nk.includes(nq)); });
    let ok = false;
    if (byKey) { used.add(byKey[0]); ok = covers(byKey[1], b.answer); }
    else {
      const byValue = entries.find(([k, v]) => !used.has(k) && covers(v, b.answer));
      if (byValue) { used.add(byValue[0]); ok = true; }
    }
    out.push({ label: ok ? b.answer : b.question, question: b.question, ok });
  }
  return out.sort((a, b) => Number(b.ok) - Number(a.ok));
}

function CatalogSheet({ seller, items, order, focusIdx, onClose, priceAsked, onBestPrice, callRevealed, copied, onCall }: {
  priceAsked: boolean;
  onBestPrice: (e: React.MouseEvent) => void;
  callRevealed: boolean;
  copied: boolean;
  onCall: (e: React.MouseEvent) => void;
  seller: SellerCard;
  items: SellerProduct[];
  order: number[];
  focusIdx: number;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-[10001] flex items-end justify-center bg-black/40 md:items-center" onClick={e => { e.stopPropagation(); onClose(); }}>
      <div role="dialog" aria-label={`${seller.name} products`} className="flex max-h-[80vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl md:max-w-md md:rounded-2xl" onClick={e => e.stopPropagation()}>
        <div className="border-b border-slate-100 px-4 py-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-slate-900">{seller.name}</p>
              <p className="text-xs text-slate-500">{items.length} products</p>
            </div>
            <button type="button" aria-label="Close" onClick={onClose} className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button>
          </div>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={onBestPrice} disabled={priceAsked} className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white transition-colors ${priceAsked ? 'bg-emerald-600' : 'bg-teal-600 hover:bg-teal-700'}`}>
              {priceAsked ? <><Check className="h-3.5 w-3.5" strokeWidth={3} />Requested</> : <><MessageSquare className="h-3.5 w-3.5" />Best Price</>}
            </button>
            <button type="button" onClick={onCall} className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${callRevealed ? `border-transparent text-white ${copied ? 'bg-emerald-600' : 'bg-slate-900 hover:bg-slate-800'}` : 'border-teal-600 bg-white text-teal-700 hover:bg-teal-50'}`}>
              <Phone className="h-3.5 w-3.5" />{callRevealed ? (copied ? 'Copied' : seller.phone ?? 'Call') : 'Call'}
            </button>
          </div>
        </div>
        <ul className="divide-y divide-slate-100 overflow-y-auto">
          {order.map(n => {
            const it = items[n];
            const specs = buildSpecView(it.specs, seller.buyerSpecs).slice(0, 3);
            const hasP = it.price && it.price !== 'Ask for price';
            return (
              <li key={`${it.name}-${n}`}>
                <div className="flex items-start gap-3 px-4 py-3 text-left">
                  {(() => {
                    const thumb = <>
                      <Package className="h-5 w-5 text-slate-300" />
                      {it.image && !it.noImage && <img src={it.image} alt={it.name} loading="lazy" className="absolute inset-0 h-full w-full bg-white object-contain" onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} />}
                    </>;
                    const box = 'relative flex h-16 w-16 flex-shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-100 bg-slate-50';
                    return it.url
                      ? <a href={it.url} target="_blank" rel="noopener noreferrer" aria-label={it.name} className={box}>{thumb}</a>
                      : <div className={box}>{thumb}</div>;
                  })()}
                  <div className="min-w-0 flex-1">
                    {it.url ? (
                      <a href={it.url} target="_blank" rel="noopener noreferrer" className="line-clamp-2 text-xs font-semibold text-slate-800 hover:text-teal-700 hover:underline">{it.name}</a>
                    ) : (
                      <p className="line-clamp-2 text-xs font-semibold text-slate-800">{it.name}</p>
                    )}
                    <div className="mt-1 space-y-0.5 text-[11px] leading-snug">
                      {specs.map(r => (
                        <p key={r.key} className="truncate">
                          {r.match ? (
                            <span className="inline-flex max-w-full items-center rounded bg-teal-100 px-1 py-px text-teal-800">
                              <Check className="mr-0.5 h-3 w-3 flex-shrink-0" strokeWidth={3} />
                              <span className="truncate"><span className="opacity-80">{r.key}:</span> <span className="font-semibold">{r.value}</span></span>
                            </span>
                          ) : (
                            <span className="text-slate-600"><span className="text-slate-400">{r.key}:</span> <span className="font-medium">{r.value}</span></span>
                          )}
                        </p>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-shrink-0 flex-col items-end">
                    <p className="text-sm font-bold text-teal-700">{hasP ? <>{it.price}<span className="text-[10px] font-semibold text-slate-500">{it.priceUnit}</span></> : <span className="text-xs font-semibold text-slate-500">Ask for price</span>}</p>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>,
    document.body,
  );
}

export default function SellerCardV3({ seller }: SellerCardV3Props) {
  const [callRevealed, setCallRevealed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [priceAsked, setPriceAsked] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  // Products in the buyer's category; a seller without catalog data contributes its primary product
  const catalog = (seller.catalog ?? []).filter(p => p.name);
  const items: SellerProduct[] = catalog.length > 0
    ? catalog
    : [{ name: seller.productName || seller.name, price: seller.askPrice ? 'Ask for price' : seller.price, priceUnit: seller.priceUnit, image: '', url: seller.paidUrl }];

  const hasBuyerSpecs = (seller.buyerSpecs?.length ?? 0) > 0;
  const fits = items.map(p => fitFor(p.specs, seller.buyerSpecs));
  const matchCount = fits.map(f => f.filter(x => x.ok).length);

  // Product shown on the card: most buyer specs covered; none covered -> lowest price
  let autoIdx = 0;
  const bestMatch = Math.max(...matchCount);
  if (hasBuyerSpecs && bestMatch > 0) {
    autoIdx = matchCount.indexOf(bestMatch);
  } else {
    let low = Infinity;
    items.forEach((p, i) => { const v = priceNum(p.price); if (v > 0 && v < low) { low = v; autoIdx = i; } });
  }
  const focusIdx = picked ?? autoIdx;
  const focus = items[focusIdx];
  const focusFits = fits[focusIdx];

  // Only the specs this product covers are shown (no chips for ones it doesn't)
  const matchedFits = focusFits.filter(f => f.ok);
  const shownFits = matchedFits.slice(0, 4);
  const extraFits = matchedFits.length - shownFits.length;
  const hasPrice = focus.price && focus.price !== 'Ask for price';

  // Catalog depth + price range across the seller's products
  const prices = items.map(p => priceNum(p.price)).filter(v => v > 0);
  const units = new Set(items.filter(p => priceNum(p.price) > 0).map(p => p.priceUnit));
  const lo = prices.length ? Math.min(...prices) : 0;
  const hi = prices.length ? Math.max(...prices) : 0;
  const range = prices.length >= 2 && lo < hi ? `${inr(lo).replace('₹ ', '₹')} – ${inr(hi).replace('₹ ', '₹')}${units.size === 1 ? [...units][0] : ''}` : null;

  const order = items.map((_, i) => i).sort((a, b) => matchCount[b] - matchCount[a] || a - b);

  const buyersServed = formatBuyersServed(seller.matchHighlight);
  const cityBuyers = seller.cityBuyers6m ?? 0;
  const place = seller.buyerCity || 'your city';
  const servedLine = buyersServed
    ? <>{buyersServed}{cityBuyers > 0 && <>, <span className="font-semibold text-teal-700">{cityBuyers} in {place}</span></>}</>
    : cityBuyers > 0 ? <span className="font-semibold text-teal-700">{cityBuyers} {cityBuyers === 1 ? 'buyer' : 'buyers'} served in {place}</span> : null;

  const payPhone = normalisePns(seller.phone);
  const payUrl = payPhone ? `${PAYMENT_PROTECTION_URL}&${PAYMENT_PROTECTION_PHONE_PARAM}=${payPhone}` : PAYMENT_PROTECTION_URL;

  function handleCall(e: React.MouseEvent) {
    e.stopPropagation();
    if (!callRevealed) { setCallRevealed(true); return; }
    if (seller.phone) {
      navigator.clipboard.writeText(seller.phone).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      });
    }
  }

  // Distance beside the location: <50 km green, 50-150 km amber, >150 km slate
  const km = Math.round(seller.distance);
  const dist = seller.hasDist === false ? null
    : km <= 0 ? { text: 'Same city', cls: 'text-emerald-600' }
    : { text: `${km} km`, cls: km < 50 ? 'text-emerald-600' : km <= 150 ? 'text-amber-600' : 'text-slate-500' };

  // Buyer requirements that other products in this seller's catalogue cover (but the shown product does not)
  const coveredElsewhere = (seller.buyerSpecs ?? []).filter((b, bi) =>
    !focusFits.some(f => f.ok && f.question === b.question) && fits.some(fl => fl.some(f => f.ok && f.question === b.question)));
  // No spec matched on the shown product: fall back to the buyer's requirements so every card carries the line
  const dealsIn = (matchedFits.length === 0 ? (seller.buyerSpecs ?? []) : coveredElsewhere).map(b => b.answer).filter(Boolean).slice(0, 3);
  const nameClass = 'block min-w-0 truncate text-center text-[15px] font-bold leading-tight text-slate-900';

  return (
    <div className="relative flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-3 text-center shadow-sm">

      {/* Seller facts */}
      {seller.paidUrl ? (
        <a href={seller.paidUrl} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()} title={seller.name} className={`${nameClass} hover:text-teal-700 hover:underline underline-offset-2`}>{seller.name}</a>
      ) : (
        <h3 title={seller.name} className={nameClass}>{seller.name}</h3>
      )}
      <p className="mt-1 flex items-center justify-center gap-1 text-xs text-slate-500">
        <MapPin className="h-3 w-3 flex-shrink-0" /><span className="truncate">{seller.city}</span>
        {dist && <><span className="text-slate-300">·</span><span className={`flex-shrink-0 font-semibold ${dist.cls}`}>{dist.text}</span></>}
      </p>
      <div className="mt-1.5 flex h-5 flex-nowrap items-center justify-center gap-x-2.5 whitespace-nowrap text-[11px] text-slate-700">
        {seller.reviews > 0 && (
          <span className="inline-flex items-center gap-1">
            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
            <span className="font-semibold text-slate-700">{seller.rating.toFixed(1)}</span>
            <span className="text-slate-400">({seller.reviews})</span>
          </span>
        )}
        {seller.hasTrustSEAL && (
          <span className="inline-flex items-center gap-1 font-semibold text-amber-700"><ShieldCheck className="h-3.5 w-3.5 text-amber-500" />TrustSEAL</span>
        )}
        {seller.responseRate ? (
          <span className="inline-flex items-center gap-1"><Phone className="h-3 w-3 text-teal-600" /><span className="font-semibold text-slate-700">{seller.responseRate}% calls picked</span></span>
        ) : null}
      </div>
      {/* Trust line: payment protection + social proof in one tight line */}
      {seller.hasTrustSEAL && (
        <p className="mt-1 flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5 text-[11px] leading-snug text-slate-600">
          {seller.hasTrustSEAL && (
            <a href={payUrl} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()} className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline underline-offset-2">
              <ShieldCheck className="h-3 w-3 flex-shrink-0" />₹5 Lac payment protected*
            </a>
          )}
        </p>
      )}

      {/* Best-matching product: name, requirement fit, price + catalog depth on one row */}
      <div className={`mt-2 border-t border-slate-100 pt-2 text-center ${items.length > 1 ? 'cursor-pointer' : ''}`} onClick={items.length > 1 ? e => { e.stopPropagation(); setSheetOpen(true); } : undefined}>
        <p className="truncate text-xs font-semibold text-slate-800">
          {focus.url ? (
            <a href={focus.url} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()} title={focus.name} className="hover:text-teal-700 hover:underline underline-offset-2">{focus.name}</a>
          ) : focus.name}
        </p>
        {shownFits.length > 0 && (
          <div className="mt-1 flex flex-wrap justify-center gap-1">
            {shownFits.map(f => (
              <span key={f.question} className="inline-flex max-w-full items-center gap-0.5 rounded-full bg-teal-100 px-2 py-0.5 text-[11px] font-semibold text-teal-800">
                <Check className="h-3 w-3 flex-shrink-0" strokeWidth={3} /><span className="truncate">{f.label}</span>
              </span>
            ))}
            {extraFits > 0 && <span className="px-1 py-0.5 text-[11px] text-slate-400">+{extraFits}</span>}
          </div>
        )}
        <div className="mt-1 flex flex-col items-center">
          <p className="max-w-full truncate text-base font-bold leading-tight text-teal-700">
            {hasPrice ? <>{focus.price}{focus.priceUnit ? <span className="text-xs font-semibold text-slate-500">{focus.priceUnit}</span> : null}</> : <span className="text-sm font-semibold text-slate-500">Ask for price</span>}
          </p>
        </div>
        {items.length > 1 && (
          <button type="button" onClick={e => { e.stopPropagation(); setSheetOpen(true); }} className="mt-1.5 flex w-full items-center justify-center gap-1 rounded-lg border border-teal-200 bg-teal-50/60 px-2 py-1 text-[11px] font-semibold text-teal-700 hover:bg-teal-50">
            <span className="truncate">See all {items.length} products{prices.length >= 2 && lo < hi ? <span className="font-medium text-teal-600"> · {short(lo)}–{short(hi)}</span> : null}</span>
            <ChevronRight className="h-3.5 w-3.5 flex-shrink-0" />
          </button>
        )}
      </div>

      {dealsIn.length > 0 && (
        <p className="mt-1.5 truncate text-center text-[11px] text-slate-500">{shownFits.length > 0 ? 'Also deals in' : 'Deals in'} <span className="font-semibold text-slate-700">{dealsIn.join(', ')}</span></p>
      )}

      {/* Social proof: last line before the CTAs */}
      {servedLine && (
        <p className="mt-1.5 flex items-center justify-center gap-1 text-center text-[11px] leading-snug text-slate-700"><TrendingUp className="h-3 w-3 flex-shrink-0 text-slate-500" /><span>{servedLine}</span></p>
      )}

      {/* CTAs: the price enquiry is for the product shown above */}
      <div className="mt-auto grid grid-cols-[minmax(0,1fr)_auto] gap-2 pt-2">
        <button
          type="button"
          onClick={e => { e.stopPropagation(); setPriceAsked(true); }}
          disabled={priceAsked}
          title={`Best price for ${focus.name}`}
          className={`flex min-w-0 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-semibold text-white transition-colors ${priceAsked ? 'bg-emerald-600' : 'bg-teal-600 hover:bg-teal-700'}`}
        >
          {priceAsked ? <><Check className="h-4 w-4 flex-shrink-0" strokeWidth={3} />Requested</> : <><MessageSquare className="h-4 w-4 flex-shrink-0" />Best Price</>}
        </button>
        <button
          type="button"
          onClick={handleCall}
          className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-[13px] font-semibold transition-colors ${callRevealed ? `border-transparent text-white ${copied ? 'bg-emerald-600' : 'bg-slate-900 hover:bg-slate-800'}` : 'border-teal-600 bg-white text-teal-700 hover:bg-teal-50'}`}
        >
          <Phone className="h-4 w-4" />
          {callRevealed ? (copied ? 'Copied' : seller.phone ?? 'Call') : 'Call'}
        </button>
      </div>

      {sheetOpen && (
        <CatalogSheet seller={seller} items={items} order={order} focusIdx={focusIdx} onClose={() => setSheetOpen(false)} priceAsked={priceAsked} onBestPrice={e => { e.stopPropagation(); setPriceAsked(true); }} callRevealed={callRevealed} copied={copied} onCall={handleCall} />
      )}
    </div>
  );
}
