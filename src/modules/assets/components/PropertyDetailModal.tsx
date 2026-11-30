import React from 'react';
import { Badge } from '../../../components/ui/Badge';
import { CartoonButton } from '../../../components/ui/CartoonButton';
import { Modal } from '../../../components/ui/Modal';
import {
  PROPERTY_APPRECIATION_RATE,
  PROPERTY_SALE_FEE_RATE,
} from '../services/assetService';
import {
  MAX_PROPERTY_RENOVATIONS,
  TENANT_TIERS,
  calculateRenovationQuote,
  calculateRepairCost,
  estimateAnnualPropertyRent,
  getPropertyCondition,
} from '../services/landlordService';
import type {
  OwnedProperty,
  PropertyListing,
  PropertyType,
  TenantRiskTier,
} from '../types';
import { PropertyArtwork } from './PropertyArtwork';
import {
  ageUpMortgageObligations,
  mortgageDownPayment,
  openingMortgage,
} from './mortgageObligations';

const TYPE_LABEL: Record<PropertyType, string> = {
  studio: 'Studio',
  condo: 'Condo',
  house: 'House',
  luxury_house: 'Luxury house',
};

function money(amount: number): string {
  return `$${Math.round(amount).toLocaleString()}`;
}

interface PropertyDetailModalProps {
  listing: PropertyListing | null;
  owned: OwnedProperty | null;
  imageSrc: string | null;
  cash: number;
  error: string | null;
  saleHousingWarning?: string | null;
  actionsDisabled: boolean;
  confirmingSale: boolean;
  onClose: () => void;
  onPurchase: (financing: 'cash' | 'mortgage') => void;
  onStartSale: () => void;
  onCancelSale: () => void;
  onConfirmSale: () => void;
  onRepair?: () => void;
  onRenovate?: () => void;
  onRentOut?: (tier: TenantRiskTier) => void;
  onEndTenantLease?: () => void;
}

export const PropertyDetailModal: React.FC<PropertyDetailModalProps> = ({
  listing,
  owned,
  imageSrc,
  cash,
  error,
  saleHousingWarning,
  actionsDisabled,
  confirmingSale,
  onClose,
  onPurchase,
  onStartSale,
  onCancelSale,
  onConfirmSale,
  onRepair,
  onRenovate,
  onRentOut,
  onEndTenantLease,
}) => {
  if (!listing) return null;
  const name = owned?.name ?? listing.name;
  const city = owned?.city ?? listing.city;
  const typeLabel = TYPE_LABEL[owned?.type ?? listing.type];
  const mortgage = owned?.mortgage ?? null;
  const obligations = ageUpMortgageObligations(mortgage ?? openingMortgage(listing.purchasePrice));
  const downPayment = mortgageDownPayment(listing.purchasePrice);
  const appreciation = Math.round(PROPERTY_APPRECIATION_RATE * 100);
  const saleFee = Math.round(PROPERTY_SALE_FEE_RATE * 100);
  const condition = owned ? getPropertyCondition(owned) : 100;
  const repairCost = owned ? calculateRepairCost(owned) : 0;
  const renoUsed = owned?.renovationCount ?? 0;
  const renoQuote = owned ? calculateRenovationQuote(owned) : null;
  const activeRental = owned?.rental ?? null;

  const actions = owned ? (
    confirmingSale ? (
      <>
        <CartoonButton variant="rose" fullWidth disabled={actionsDisabled} onClick={onConfirmSale}>
          Confirm sale
        </CartoonButton>
        <CartoonButton variant="white" fullWidth disabled={actionsDisabled} onClick={onCancelSale}>
          Cancel
        </CartoonButton>
      </>
    ) : (
      <CartoonButton
        variant="white"
        fullWidth
        disabled={actionsDisabled || Boolean(activeRental)}
        onClick={onStartSale}
      >
        {activeRental ? 'End tenant lease to sell' : 'Sell'}
      </CartoonButton>
    )
  ) : (
    <>
      <CartoonButton variant="emerald" fullWidth disabled={actionsDisabled} onClick={() => onPurchase('cash')}>
        Buy with cash
      </CartoonButton>
      <CartoonButton variant="sky" fullWidth disabled={actionsDisabled} onClick={() => onPurchase('mortgage')}>
        Buy with mortgage
      </CartoonButton>
    </>
  );

  return (
    <Modal isOpen title={name} onClose={onClose} maxWidth="lg" actions={
      <>
        {actions}
        <CartoonButton variant="slate" fullWidth onClick={onClose}>Close</CartoonButton>
      </>
    }>
      <PropertyArtwork src={imageSrc} name={name} className="h-40 w-full rounded-2xl border-2 border-slate-900" />
      <div className="flex items-center gap-1.5">
        <span className="text-xs font-bold text-slate-500">{city}</span>
        <Badge variant="sky" size="xs">{typeLabel}</Badge>
      </div>

      {owned ? (
        <dl className="grid grid-cols-2 gap-2 text-[11px] font-bold text-slate-600">
          <div>
            <dt>Purchase price</dt>
            <dd className="font-mono text-slate-950">{money(owned.purchasePrice)}</dd>
          </div>
          <div>
            <dt>Bought at age</dt>
            <dd className="font-mono text-slate-950">{owned.purchaseAge}</dd>
          </div>
          <div>
            <dt>Current value</dt>
            <dd className="font-mono text-slate-950">{money(owned.marketValue)}</dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd className="text-slate-950">{mortgage && mortgage.principal > 0 ? 'Mortgage' : 'Owned outright'}</dd>
          </div>
          {mortgage ? (
            <div>
              <dt>Mortgage principal</dt>
              <dd className="font-mono text-slate-950">{money(mortgage.principal)}</dd>
            </div>
          ) : null}
          <div>
            <dt>Annual upkeep</dt>
            <dd className="font-mono text-slate-950">{money(listing.annualMaintenance)}</dd>
          </div>
        </dl>
      ) : (
        <>
          <div className="flex items-center justify-between text-xs font-black text-slate-950">
            <span>Purchase price</span>
            <span className="font-mono">{money(listing.purchasePrice)}</span>
          </div>
          <p className="text-[10px] font-black uppercase tracking-wide text-slate-500">Due today</p>
          <div className="rounded-xl border-2 border-slate-200 p-2.5 text-[11px] font-bold text-slate-700 flex flex-col gap-1">
            <div className="flex justify-between">
              <span>Cash purchase</span>
              <span className="font-mono text-slate-950">{money(listing.purchasePrice)}</span>
            </div>
            <div className="flex justify-between">
              <span>Mortgage down payment</span>
              <span className="font-mono text-slate-950">{money(downPayment)}</span>
            </div>
            <p className="text-[10px] font-bold text-slate-500">
              The down payment is the only mortgage money due now. You have {money(cash)} cash.
            </p>
          </div>
        </>
      )}

      {!owned || (mortgage && mortgage.principal > 0) ? (
        <>
          <p className="text-[10px] font-black uppercase tracking-wide text-slate-500">Each year afterward</p>
          <div className="rounded-xl border-2 border-slate-200 p-2.5 text-[11px] font-bold text-slate-700 flex flex-col gap-1">
            {!owned || mortgage ? (
              <>
                <div className="flex justify-between">
                  <span>Mortgage interest</span>
                  <span className="font-mono text-slate-950">{money(obligations.annualInterest)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Scheduled principal</span>
                  <span className="font-mono text-slate-950">{money(obligations.annualPrincipal)}</span>
                </div>
              </>
            ) : null}
            <div className="flex justify-between">
              <span>Upkeep</span>
              <span className="font-mono text-slate-950">{money(listing.annualMaintenance)}</span>
            </div>
            {!owned ? (
              <p className="text-[10px] font-bold text-slate-500">
                Interest and principal are later mortgage obligations, not part of today's down payment. A cash purchase has no mortgage, but it still pays upkeep each year.
              </p>
            ) : null}
          </div>
        </>
      ) : (
        <p className="text-[11px] font-bold text-slate-600">
          No mortgage interest or principal is due. Upkeep remains {money(listing.annualMaintenance)} each year.
        </p>
      )}

      <p className="text-[10px] font-bold text-slate-500">
        Market value rises about {appreciation}% each Age Up. Selling costs {saleFee}% of the current market value and pays off any remaining principal.
      </p>

      {owned && (
        <div className="flex flex-col gap-2.5 pt-2 border-t border-slate-200">
          {/* Condition & Renovations */}
          <div className="rounded-xl border-2 border-slate-200 p-2.5 flex flex-col gap-2">
            <div className="flex items-center justify-between text-[11px] font-black text-slate-900">
              <span>Condition &amp; Remodeling</span>
              <Badge
                variant={condition >= 75 ? 'emerald' : condition >= 45 ? 'amber' : 'rose'}
                size="xs"
              >
                {condition}% Condition
              </Badge>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {onRepair && (
                <CartoonButton
                  variant="white"
                  size="sm"
                  fullWidth
                  disabled={actionsDisabled || condition >= 100 || cash < repairCost}
                  onClick={onRepair}
                >
                  {condition >= 100 ? '100% Repaired' : `Repair (${money(repairCost)})`}
                </CartoonButton>
              )}
              {onRenovate && renoQuote && (
                <CartoonButton
                  variant="sky"
                  size="sm"
                  fullWidth
                  disabled={
                    actionsDisabled ||
                    Boolean(activeRental) ||
                    renoUsed >= MAX_PROPERTY_RENOVATIONS ||
                    cash < renoQuote.cost
                  }
                  onClick={onRenovate}
                >
                  {renoUsed >= MAX_PROPERTY_RENOVATIONS
                    ? `Max ${MAX_PROPERTY_RENOVATIONS} Flips`
                    : `Renovate (${money(renoQuote.cost)})`}
                </CartoonButton>
              )}
            </div>
            {renoQuote && renoUsed < MAX_PROPERTY_RENOVATIONS && (
              <p className="text-[10px] font-bold text-slate-500">
                Renovation boosts market value to {money(renoQuote.newValue)} (+{renoUsed}/{MAX_PROPERTY_RENOVATIONS} used).
              </p>
            )}
          </div>

          {/* Landlord Management */}
          <div className="rounded-xl border-2 border-slate-200 p-2.5 flex flex-col gap-2">
            <div className="flex items-center justify-between text-[11px] font-black text-slate-900">
              <span>Landlord Mode</span>
              <Badge variant={activeRental ? 'emerald' : 'slate'} size="xs">
                {activeRental ? `Rented (${money(activeRental.annualRent)}/yr)` : 'Owner / Vacant'}
              </Badge>
            </div>

            {activeRental ? (
              <>
                <div className="text-[11px] font-bold text-slate-600">
                  Tenant: <span className="text-slate-950">{activeRental.tenantName}</span> •{' '}
                  {activeRental.yearsOccupied}y occupied
                </div>
                {onEndTenantLease && (
                  <CartoonButton
                    variant="amber"
                    size="sm"
                    fullWidth
                    disabled={actionsDisabled}
                    onClick={onEndTenantLease}
                  >
                    End Tenant Lease
                  </CartoonButton>
                )}
              </>
            ) : (
              onRentOut && (
                <div className="flex flex-col gap-1.5">
                  <p className="text-[10px] font-bold text-slate-500">
                    Place a tenant to earn annual passive rent (requires another home or active apartment lease).
                  </p>
                  {TENANT_TIERS.map((tier) => {
                    const estRent = estimateAnnualPropertyRent(owned, tier.id);
                    return (
                      <CartoonButton
                        key={tier.id}
                        variant="emerald"
                        size="sm"
                        fullWidth
                        disabled={actionsDisabled}
                        onClick={() => onRentOut(tier.id)}
                      >
                        {tier.label} (+{money(estRent)}/yr)
                      </CartoonButton>
                    );
                  })}
                </div>
              )
            )}
          </div>
        </div>
      )}

      {confirmingSale && saleHousingWarning ? (
        <div className="rounded-xl border-2 border-amber-700 bg-amber-50 px-3 py-2 text-[11px] font-bold text-amber-950">
          {saleHousingWarning}
        </div>
      ) : null}
      {error ? (
        <div className="rounded-xl border-2 border-rose-700 bg-rose-50 px-3 py-2 text-[11px] font-bold text-rose-900">
          {error}
        </div>
      ) : null}
    </Modal>
  );
};
