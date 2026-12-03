import {Check, Ruler, Save} from 'lucide-react';
import {type FormEvent, useEffect, useState} from 'react';
import {MEMBERS, US_SHOE_SIZE_REFERENCE} from '../data/catalogs';
import {formatArs, formatUsd} from '../services/storage';
import type {MemberId, MemberProfile, MemberSizes, PurchaseRecord, WishlistItem} from '../types/shopping';

interface GroupProfilesSectionProps {
  profiles: Record<MemberId, MemberProfile>;
  wishlist: WishlistItem[];
  purchases: PurchaseRecord[];
  dolarBlueRate: number;
  onUpdateProfile: (memberId: MemberId, sizes: MemberSizes) => void;
}

export function GroupProfilesSection({
  profiles,
  wishlist,
  purchases,
  dolarBlueRate,
  onUpdateProfile,
}: GroupProfilesSectionProps) {
  const [activeMember, setActiveMember] = useState<MemberId>('lore');
  const [draft, setDraft] = useState<MemberSizes>(profiles.lore.sizes);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setDraft(profiles[activeMember].sizes);
    setSavedNotice(false);
  }, [activeMember, profiles]);

  const currentMemberMeta = MEMBERS.find((m) => m.id === activeMember) ?? MEMBERS[0];

  const memberPendingCount = wishlist.filter(
    (item) => item.memberId === activeMember && !item.purchased
  ).length;
  const memberPurchases = purchases.filter((p) => p.memberId === activeMember);
  const memberSpentUsd = memberPurchases.reduce((sum, p) => sum + p.finalPriceUsd, 0);
  const memberSpentArs = memberSpentUsd * dolarBlueRate;

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    onUpdateProfile(activeMember, draft);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2200);
  };

  return (
    <section aria-labelledby="profiles-heading" className="space-y-5">
      <div>
        <h1 id="profiles-heading" className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
          Perfiles del grupo y talles US
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Tené a mano los talles americanos y en centímetros de Lore, Tía Celia, Rena y Máximo para elegir sin dudar en el probador.
        </p>
      </div>

      {/* 4 Member Tabs */}
      <div
        role="tablist"
        aria-label="Integrantes del Grupo Lore"
        className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-200/70 p-1.5 sm:grid-cols-4"
      >
        {MEMBERS.map((member) => {
          const isActive = activeMember === member.id;
          return (
            <button
              key={member.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveMember(member.id)}
              className={`min-h-[46px] rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'bg-white text-slate-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              {member.name}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        {/* Editable Size Card */}
        <form
          onSubmit={handleSave}
          className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-xs sm:p-7 lg:col-span-7 space-y-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <p className={`text-xs font-semibold ${currentMemberMeta.accentText}`}>
                {currentMemberMeta.shortRole}
              </p>
              <h2 className="mt-1 text-xl font-bold text-slate-950">{currentMemberMeta.name}</h2>
            </div>

            <div className="text-left font-mono text-xs tabular-nums sm:text-right">
              <p className="font-sans text-slate-500">
                {memberPendingCount} en lista · {memberPurchases.length}{' '}
                {memberPurchases.length === 1 ? 'compra' : 'compras'}
              </p>
              <p className="mt-0.5 text-sm font-bold text-slate-950">
                {formatUsd(memberSpentUsd)}{' '}
                <span className="font-medium text-teal-700">({formatArs(memberSpentArs)})</span>
              </p>
            </div>
          </div>

          <div className="space-y-4">
            {/* Zapatillas / Botines */}
            <div>
              <h3 className="text-sm font-bold text-slate-900">Zapatillas y botines</h3>
              <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-600">Talle US</span>
                  <input
                    type="text"
                    value={draft.shoesUs}
                    onChange={(e) => setDraft({...draft, shoesUs: e.target.value})}
                    placeholder="Ej: 8 W o 9.5 M"
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 font-mono text-sm tabular-nums text-slate-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-600">Medida plantilla (cm)</span>
                  <input
                    type="text"
                    value={draft.shoesCm}
                    onChange={(e) => setDraft({...draft, shoesCm: e.target.value})}
                    placeholder="Ej: 25 cm"
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 font-mono text-sm tabular-nums text-slate-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                  />
                </label>
              </div>
            </div>

            {/* Remeras / Buzos */}
            <div className="border-t border-slate-100 pt-4">
              <h3 className="text-sm font-bold text-slate-900">Remeras y buzos</h3>
              <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-600">Talle US</span>
                  <input
                    type="text"
                    value={draft.topsUs}
                    onChange={(e) => setDraft({...draft, topsUs: e.target.value})}
                    placeholder="Ej: S / M / L"
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 font-mono text-sm text-slate-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-600">Calce / Notas (cm)</span>
                  <input
                    type="text"
                    value={draft.topsNotes}
                    onChange={(e) => setDraft({...draft, topsNotes: e.target.value})}
                    placeholder="Ej: Buzos M, remeras S"
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                  />
                </label>
              </div>
            </div>

            {/* Pantalones / Shorts */}
            <div className="border-t border-slate-100 pt-4">
              <h3 className="text-sm font-bold text-slate-900">Pantalones y shorts</h3>
              <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-600">Talle US / Jean</span>
                  <input
                    type="text"
                    value={draft.bottomsUs}
                    onChange={(e) => setDraft({...draft, bottomsUs: e.target.value})}
                    placeholder="Ej: 6 US (28) o W32 L30"
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 font-mono text-sm tabular-nums text-slate-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-600">Cintura / Largo (cm)</span>
                  <input
                    type="text"
                    value={draft.bottomsCm}
                    onChange={(e) => setDraft({...draft, bottomsCm: e.target.value})}
                    placeholder="Ej: Cintura 76 cm"
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                  />
                </label>
              </div>
            </div>

            {/* Preferences */}
            <div className="border-t border-slate-100 pt-4">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-700">
                  Preferencias y notas de compra de {currentMemberMeta.name}
                </span>
                <textarea
                  rows={2}
                  value={draft.preferences}
                  onChange={(e) => setDraft({...draft, preferences: e.target.value})}
                  placeholder="Colores preferidos, marcas, aclaraciones..."
                  className="w-full rounded-xl border border-slate-300 p-3.5 text-sm text-slate-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                />
              </label>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 pt-2">
            <span className="text-xs text-slate-500">
              Se guarda automáticamente en tu dispositivo.
            </span>
            <button
              type="submit"
              className={`inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                savedNotice ? 'bg-teal-600' : 'bg-orange-600 hover:bg-orange-700'
              }`}
            >
              {savedNotice ? (
                <>
                  <Check className="h-4 w-4" aria-hidden="true" />
                  <span>Talles guardados</span>
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" aria-hidden="true" />
                  <span>Guardar cambios</span>
                </>
              )}
            </button>
          </div>
        </form>

        {/* Quick Reference Card: CM <-> US <-> AR */}
        <aside className="rounded-3xl border border-slate-200/90 bg-white p-5 sm:p-6 lg:col-span-5">
          <div className="flex items-center gap-2">
            <Ruler className="h-4 w-4 text-orange-600" aria-hidden="true" />
            <h2 className="text-base font-bold text-slate-950">
              Guía rápida calzado (cm · AR · US)
            </h2>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            En Nike, Adidas y Ross la medida más confiable para no errarle nunca es la de centímetros (CM / JP) que figura en la lengüeta.
          </p>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 font-semibold">CM</th>
                  <th className="py-2 font-semibold">AR</th>
                  <th className="py-2 font-semibold">US Mujer</th>
                  <th className="py-2 font-semibold">US Hombre</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono tabular-nums text-slate-800">
                {US_SHOE_SIZE_REFERENCE.map((row) => (
                  <tr key={row.cm}>
                    <td className="py-2 font-semibold text-slate-950">{row.cm}</td>
                    <td className="py-2">{row.ar}</td>
                    <td className="py-2 text-orange-700">{row.usWomen}</td>
                    <td className="py-2 text-slate-900">{row.usMen}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </aside>
      </div>
    </section>
  );
}
