import React, { useState } from 'react';
import { Building2, Lock } from 'lucide-react';
import { ActionOutcomeModal } from '../../../components/ui/ActionOutcomeModal';
import { Badge } from '../../../components/ui/Badge';
import { CartoonButton } from '../../../components/ui/CartoonButton';
import type { CharacterProfile } from '../../../types/game';
import { validProperties } from '../../assets/services/assetService';
import { isCurrentlyIncarcerated } from '../../crime/services/crimeSelectors';
import {
  APARTMENT_LEASE_CATALOG,
  APARTMENT_MOVE_IN_DEPOSIT_RATE,
} from '../data/bankingCatalog';
import {
  cancelApartmentLease,
  signApartmentLease,
} from '../services/bankingService';
import { getActiveApartmentLease } from '../services/financeSelectors';
import type { FinanceActionResult } from '../types';

interface ApartmentLeasingSectionProps {
  character: CharacterProfile;
  onUpdateCharacter: (updated: CharacterProfile) => void;
}

function money(amount: number): string {
  return `$${Math.round(amount).toLocaleString()}`;
}

export const ApartmentLeasingSection: React.FC<ApartmentLeasingSectionProps> = ({
  character,
  onUpdateCharacter,
}) => {
  const [outcome, setOutcome] = useState<{
    title: string;
    message: string;
    succeeded: boolean;
  } | null>(null);

  const incarcerated = isCurrentlyIncarcerated(character);
  const activeLease = getActiveApartmentLease(character);
  const ownsHome = validProperties(character).length > 0;

  const handleResult = (title: string, res: FinanceActionResult) => {
    if (res.ok) {
      onUpdateCharacter(res.character);
    }
    setOutcome({
      title,
      message: res.ok
        ? (res.message ?? 'Lease updated.')
        : (res.reason ?? 'Could not complete lease change.'),
      succeeded: res.ok,
    });
  };

  return (
    <div className="flex flex-col gap-3">
      {incarcerated && (
        <div className="rounded-2xl border-2 border-rose-800 bg-rose-50 px-3 py-2 text-[11px] font-bold text-rose-900 flex items-center gap-2">
          <Lock className="w-4 h-4 flex-shrink-0" />
          <span>Apartment leasing is paused while incarcerated.</span>
        </div>
      )}

      {activeLease ? (
        <div className="rounded-2xl border-2 border-slate-900 bg-emerald-50 p-3.5 shadow-[2px_3px_0_#0f172a] flex flex-col gap-2">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[10px] font-black uppercase tracking-wide text-emerald-800">
                Active Lease
              </div>
              <div className="text-sm font-black text-slate-950">{activeLease.name}</div>
              <div className="text-[11px] font-bold text-slate-600">
                {money(activeLease.annualRent)}/yr • Since Age {activeLease.startedAtAge}
                {activeLease.happinessBonus > 0
                  ? ` • +${activeLease.happinessBonus} Happy/yr`
                  : ''}
              </div>
            </div>
            <Badge variant="emerald" size="xs">
              Rented
            </Badge>
          </div>

          {!ownsHome && (
            <p className="text-[10px] font-bold text-amber-800">
              Ending your lease without owning a home may leave you unhoused.
            </p>
          )}

          <CartoonButton
            variant="white"
            size="sm"
            fullWidth
            disabled={incarcerated}
            onClick={() => handleResult('End Lease', cancelApartmentLease(character))}
          >
            End Lease
          </CartoonButton>
        </div>
      ) : (
        <div className="rounded-2xl border-2 border-slate-200 bg-slate-50 p-3 text-[11px] font-bold text-slate-600">
          Renting an apartment satisfies independent housing without needing a mortgage down payment. Rent is billed yearly from wallet cash on Age Up.
        </div>
      )}

      <div className="flex flex-col gap-2">
        <h3 className="text-xs font-black text-slate-950">Available Apartments</h3>
        {APARTMENT_LEASE_CATALOG.map((listing) => {
          const isCurrent = activeLease?.catalogId === listing.id;
          const deposit = Math.round(listing.annualRent * APARTMENT_MOVE_IN_DEPOSIT_RATE);
          const canAffordDeposit = character.cash >= deposit;

          return (
            <div
              key={listing.id}
              className="rounded-2xl border-2 border-slate-900 bg-white p-3.5 shadow-[2px_2px_0_#0f172a] flex flex-col gap-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl border-2 border-slate-900 bg-sky-300 flex items-center justify-center flex-shrink-0">
                    <Building2 className="w-4 h-4 text-slate-950 stroke-[2.5]" />
                  </div>
                  <div>
                    <div className="text-xs font-black text-slate-950">{listing.name}</div>
                    <div className="text-[10px] font-bold text-slate-500">
                      {money(listing.annualRent)} / year • Move-in deposit {money(deposit)}
                    </div>
                  </div>
                </div>
                {listing.happinessBonus > 0 && (
                  <Badge variant="sky" size="xs">
                    +{listing.happinessBonus} Happy/yr
                  </Badge>
                )}
              </div>

              <p className="text-[11px] font-bold text-slate-600">{listing.description}</p>

              <CartoonButton
                variant={isCurrent ? 'slate' : 'sky'}
                size="sm"
                fullWidth
                disabled={incarcerated || isCurrent || !canAffordDeposit}
                onClick={() =>
                  handleResult('Sign Apartment Lease', signApartmentLease(character, listing.id))
                }
              >
                {isCurrent
                  ? 'Current Apartment'
                  : !canAffordDeposit
                    ? `Need ${money(deposit)} Cash Deposit`
                    : `Rent (${money(deposit)} Deposit)`}
              </CartoonButton>
            </div>
          );
        })}
      </div>

      {outcome && (
        <ActionOutcomeModal
          isOpen
          onClose={() => setOutcome(null)}
          title={outcome.title}
          message={outcome.message}
          continueVariant={outcome.succeeded ? 'emerald' : 'amber'}
        />
      )}
    </div>
  );
};
