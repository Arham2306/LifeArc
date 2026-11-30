import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Car,
  ChevronRight,
  Home,
  Landmark,
  Lock,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';
import { CartoonButton } from '../../../components/ui/CartoonButton';
import type { CharacterProfile } from '../../../types/game';
import { ApartmentLeasingSection } from '../../finance/components/ApartmentLeasingSection';
import { BankingView } from '../../finance/components/BankingView';
import { InvestmentsView } from '../../finance/components/InvestmentsView';
import { VehiclesView } from '../../finance/components/VehiclesView';
import { isCurrentlyIncarcerated } from '../../crime/services/crimeSelectors';
import {
  estimateAnnualPassiveIncome,
  getActiveApartmentLease,
  getOwnedVehicles,
  getSanitizedFinanceState,
  getTotalCdPrincipal,
  getTotalInvestmentsMarketValue,
  getTotalPersonalLoanPrincipal,
  getTotalVehiclesMarketValue,
} from '../../finance/services/financeSelectors';
import {
  getEffectiveMarketState,
  getMarketRegimeMeta,
} from '../../finance/services/marketService';
import { PROPERTY_CATALOG, getPropertyListing } from '../data/propertyCatalog';
import { propertyIllustration } from '../data/propertyIllustrations';
import {
  PROPERTY_PORTFOLIO_CAP,
  calculatePlayerNetWorth,
  isValidOwnedProperty,
  purchaseProperty,
  sellProperty,
  validProperties,
} from '../services/assetService';
import { getHousingSummary } from '../services/housingService';
import {
  endTenantLease,
  getPropertyCondition,
  renovateProperty,
  rentOutProperty,
  repairProperty,
} from '../services/landlordService';
import type { OwnedProperty, PropertyType, TenantRiskTier } from '../types';
import { HousingStatusBanner } from './HousingStatusBanner';
import { PropertyArtwork } from './PropertyArtwork';
import { PropertyDetailModal } from './PropertyDetailModal';
import { PropertyListingCard } from './PropertyListingCard';
import { createTransactionGuard } from './transactionGuard';

export type AssetsHubSection = 'banking' | 'investments' | 'real_estate' | 'vehicles';
export type RealEstateSubTab = 'homes' | 'rent';

interface AssetsScreenProps {
  character: CharacterProfile;
  onUpdateCharacter: (updated: CharacterProfile) => void;
  onBackToMenu: () => void;
  initialSection?: AssetsHubSection | null;
}

type AssetSelection =
  | { kind: 'listing'; catalogId: string }
  | { kind: 'owned'; propertyId: string }
  | null;

const TYPE_LABEL: Record<PropertyType, string> = {
  studio: 'Studio',
  condo: 'Condo',
  house: 'House',
  luxury_house: 'Luxury house',
};

const TYPE_ORDER: PropertyType[] = ['studio', 'condo', 'house', 'luxury_house'];

function money(amount: number): string {
  return `$${Math.round(amount).toLocaleString()}`;
}

export const AssetsScreen: React.FC<AssetsScreenProps> = ({
  character,
  onUpdateCharacter,
  onBackToMenu,
  initialSection = null,
}) => {
  const guardRef = useRef(createTransactionGuard());
  const [activeSection, setActiveSection] = useState<AssetsHubSection | null>(initialSection);
  const [realEstateSubTab, setRealEstateSubTab] = useState<RealEstateSubTab>('homes');
  const [selection, setSelection] = useState<AssetSelection>(null);

  const selectionKey =
    selection === null
      ? ''
      : selection.kind === 'listing'
        ? `listing:${selection.catalogId}`
        : `owned:${selection.propertyId}`;

  useEffect(() => {
    guardRef.current.reset();
  }, [selectionKey]);

  const owned = validProperties(character);
  const stored = character.assets?.properties;
  const malformedCount = Array.isArray(stored)
    ? stored.filter((entry) => !isValidOwnedProperty(entry)).length
    : 0;
  const propertyValue = owned.reduce((sum, property) => sum + property.marketValue, 0);
  const mortgageBalance = owned.reduce(
    (sum, property) => sum + (property.mortgage?.principal ?? 0),
    0,
  );
  const cdPrincipal = getTotalCdPrincipal(character);
  const bankAndCds = Math.round((character.bankBalance || 0) + cdPrincipal);
  const investmentsValue = getTotalInvestmentsMarketValue(character);
  const marketRegimeMeta = getMarketRegimeMeta(getEffectiveMarketState(character).regime);
  const ownedVehicles = getOwnedVehicles(character);
  const vehiclesValue = getTotalVehiclesMarketValue(character);
  const personalLoansBalance = getTotalPersonalLoanPrincipal(character);
  const studentDebt = Math.max(0, character.education?.studentDebt ?? 0);
  const totalDebt = Math.round(mortgageBalance + personalLoansBalance + studentDebt);
  const rentalPassiveIncome = owned.reduce(
    (sum, p) => sum + (p.rental?.annualRent ?? 0),
    0,
  );
  const passiveIncomeEstimate =
    estimateAnnualPassiveIncome(character) + Math.round(rentalPassiveIncome);
  const financeState = getSanitizedFinanceState(character);
  const activeLease = getActiveApartmentLease(character);
  const housingSummary = getHousingSummary(character);
  const incarcerated = isCurrentlyIncarcerated(character);

  const selectedOwned =
    selection?.kind === 'owned'
      ? owned.find((property) => property.id === selection.propertyId) ?? null
      : null;
  const selectedListing =
    selection?.kind === 'listing'
      ? getPropertyListing(selection.catalogId) ?? null
      : selectedOwned
        ? getPropertyListing(selectedOwned.catalogId) ?? null
        : null;

  const openSelection = (next: AssetSelection) => {
    setSelection(next);
  };

  const directoryRows: Array<{
    id: AssetsHubSection;
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    iconBg: string;
    badgeLabel?: string;
    badgeVariant?: 'emerald' | 'amber' | 'sky' | 'slate' | 'rose';
  }> = [
    {
      id: 'banking',
      title: 'Banking & Credit',
      subtitle: 'High-yield savings (4.25% APY), CDs & personal loans',
      icon: <Landmark className="w-5 h-5 stroke-[2.5] text-emerald-950" />,
      iconBg: 'bg-emerald-400',
      badgeLabel:
        financeState.loans.length > 0
          ? `${financeState.loans.length} Loan${financeState.loans.length === 1 ? '' : 's'}`
          : bankAndCds > 0
            ? money(bankAndCds)
            : financeState.savingsAccountActive
              ? 'Active'
              : undefined,
      badgeVariant: financeState.loans.length > 0 ? 'amber' : 'emerald',
    },
    {
      id: 'investments',
      title: 'Investments & Crypto',
      subtitle: 'Index ETFs, stocks, bonds & cryptocurrencies with live market cycles',
      icon: <TrendingUp className="w-5 h-5 stroke-[2.5] text-indigo-950" />,
      iconBg: 'bg-indigo-400',
      badgeLabel: investmentsValue > 0 ? money(investmentsValue) : marketRegimeMeta.label,
      badgeVariant: investmentsValue > 0 ? 'emerald' : marketRegimeMeta.badgeVariant,
    },
    {
      id: 'real_estate',
      title: 'Real Estate & Housing',
      subtitle: 'Rent an apartment, renovate & manage tenants or buy/sell homes',
      icon: <Home className="w-5 h-5 stroke-[2.5] text-sky-950" />,
      iconBg: 'bg-sky-400',
      badgeLabel:
        owned.length > 0
          ? `${owned.length} Home${owned.length === 1 ? '' : 's'}`
          : activeLease
            ? 'Renting'
            : housingSummary.status === 'unhoused'
              ? 'Unhoused'
              : 'Listings',
      badgeVariant:
        owned.length > 0 || activeLease
          ? 'emerald'
          : housingSummary.status === 'unhoused'
            ? 'rose'
            : 'sky',
    },
    {
      id: 'vehicles',
      title: 'Vehicles & Luxury',
      subtitle: 'License-gated cars, boats, aircraft & appreciating luxury collectibles',
      icon: <Car className="w-5 h-5 stroke-[2.5] text-amber-950" />,
      iconBg: 'bg-amber-400',
      badgeLabel:
        ownedVehicles.length > 0 ? `${ownedVehicles.length} Owned` : 'Showroom',
      badgeVariant: ownedVehicles.length > 0 ? 'amber' : 'slate',
    },
  ];

  const sectionHeaderTitle =
    activeSection === 'banking'
      ? 'Banking & Credit'
      : activeSection === 'investments'
        ? 'Investments & Crypto'
        : activeSection === 'real_estate'
          ? 'Real Estate & Housing'
          : activeSection === 'vehicles'
            ? 'Vehicles & Luxury'
            : 'Assets & Finance';

  return (
    <div className="p-4 flex flex-col gap-3.5 bg-white min-h-[480px]">
      <div className="flex items-center justify-between gap-2">
        <CartoonButton
          variant="white"
          size="sm"
          icon={<ArrowLeft className="w-4 h-4" />}
          onClick={() => (activeSection ? setActiveSection(null) : onBackToMenu())}
        >
          {activeSection ? 'Back to Finance' : 'Back to Menu'}
        </CartoonButton>
        <Badge variant="emerald" size="sm">
          Cash: {money(character.cash)}
        </Badge>
      </div>

      {activeSection === null ? (
        <>
          <div className="rounded-2xl border-2 border-slate-900 bg-sky-50 p-3.5 shadow-[2px_3px_0_#0f172a] flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Wallet className="w-4 h-4 text-sky-900 stroke-[2.5]" />
                <span className="text-xs font-black uppercase tracking-wide text-sky-950">
                  {sectionHeaderTitle}
                </span>
              </div>
              <span className="text-sm font-black font-mono text-emerald-800">
                {money(calculatePlayerNetWorth(character))}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[10px] font-bold text-slate-600">
              <div className="rounded-xl border border-slate-200 bg-white p-2">
                <div>Wallet Cash</div>
                <div className="font-mono text-xs font-black text-slate-950 mt-0.5">
                  {money(character.cash)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-2">
                <div>Bank &amp; CDs</div>
                <div className="font-mono text-xs font-black text-emerald-800 mt-0.5">
                  {money(bankAndCds)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-2">
                <div>Investments</div>
                <div className="font-mono text-xs font-black text-indigo-800 mt-0.5">
                  {money(investmentsValue)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-2">
                <div>Real Estate</div>
                <div className="font-mono text-xs font-black text-slate-950 mt-0.5">
                  {money(propertyValue)}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between text-[10px] font-bold text-slate-600 flex-wrap gap-1">
              <span>
                {owned.length} of {PROPERTY_PORTFOLIO_CAP} homes
                {activeLease ? ` • Renting ${activeLease.name}` : ''}
                {vehiclesValue > 0 ? ` • Garage ${money(vehiclesValue)}` : ''}
                {totalDebt > 0 ? ` • Debt ${money(totalDebt)}` : ''}
              </span>
              {passiveIncomeEstimate > 0 && (
                <span className="font-mono font-black text-emerald-700">
                  Est. +{money(passiveIncomeEstimate)}/yr passive
                </span>
              )}
            </div>
          </div>

          <HousingStatusBanner character={character} />

          <div className="flex flex-col gap-2.5">
            {directoryRows.map((row) => (
              <button
                key={row.id}
                type="button"
                onClick={() => setActiveSection(row.id)}
                className="w-full text-left flex items-center gap-3 p-3.5 rounded-2xl border-2 border-slate-900 bg-white hover:bg-sky-50/60 shadow-[2px_3px_0_#0f172a] active:translate-y-0.5 transition-all cursor-pointer"
              >
                <div
                  className={`w-11 h-11 rounded-xl border-2 border-slate-900 ${row.iconBg} flex items-center justify-center flex-shrink-0`}
                >
                  {row.icon}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-black text-slate-950">{row.title}</span>
                    {row.badgeLabel && (
                      <Badge variant={row.badgeVariant ?? 'slate'} size="xs">
                        {row.badgeLabel}
                      </Badge>
                    )}
                  </div>
                  <p className="text-[11px] font-bold text-slate-500 mt-0.5 leading-snug">
                    {row.subtitle}
                  </p>
                </div>
                <ChevronRight className="w-5 h-5 text-slate-400 flex-shrink-0" />
              </button>
            ))}
          </div>
        </>
      ) : activeSection === 'banking' ? (
        <>
          <div className="rounded-2xl border-2 border-slate-900 bg-white p-3 shadow-[2px_2px_0_#0f172a] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Landmark className="w-4 h-4 text-emerald-700 stroke-[2.5]" />
              <span className="text-sm font-black text-slate-950">{sectionHeaderTitle}</span>
            </div>
            <span className="text-[11px] font-mono font-black text-emerald-800">
              Bank: {money(character.bankBalance)}
            </span>
          </div>
          <BankingView character={character} onUpdateCharacter={onUpdateCharacter} />
        </>
      ) : activeSection === 'investments' ? (
        <>
          <div className="rounded-2xl border-2 border-slate-900 bg-white p-3 shadow-[2px_2px_0_#0f172a] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-indigo-700 stroke-[2.5]" />
              <span className="text-sm font-black text-slate-950">{sectionHeaderTitle}</span>
            </div>
            <span className="text-[11px] font-mono font-black text-indigo-800">
              {money(investmentsValue)}
            </span>
          </div>
          <InvestmentsView character={character} onUpdateCharacter={onUpdateCharacter} />
        </>
      ) : activeSection === 'vehicles' ? (
        <>
          <div className="rounded-2xl border-2 border-slate-900 bg-white p-3 shadow-[2px_2px_0_#0f172a] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Car className="w-4 h-4 text-amber-700 stroke-[2.5]" />
              <span className="text-sm font-black text-slate-950">{sectionHeaderTitle}</span>
            </div>
            <span className="text-[11px] font-mono font-black text-amber-800">
              {money(vehiclesValue)}
            </span>
          </div>
          <VehiclesView character={character} onUpdateCharacter={onUpdateCharacter} />
        </>
      ) : (
        <>
          <div className="rounded-2xl border-2 border-slate-900 bg-white p-3 shadow-[2px_2px_0_#0f172a] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Home className="w-4 h-4 text-sky-700 stroke-[2.5]" />
              <span className="text-sm font-black text-slate-950">{sectionHeaderTitle}</span>
            </div>
            <span className="text-[11px] font-bold text-slate-500">
              {owned.length}/{PROPERTY_PORTFOLIO_CAP} Homes
            </span>
          </div>

          <HousingStatusBanner character={character} />

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setRealEstateSubTab('homes')}
              className={`px-3 py-2 rounded-xl border-2 border-slate-900 text-xs font-black transition-all cursor-pointer ${
                realEstateSubTab === 'homes'
                  ? 'bg-sky-400 text-slate-950 shadow-[2px_2px_0_#0f172a]'
                  : 'bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              Buy &amp; Own Homes
            </button>
            <button
              type="button"
              onClick={() => setRealEstateSubTab('rent')}
              className={`px-3 py-2 rounded-xl border-2 border-slate-900 text-xs font-black transition-all cursor-pointer ${
                realEstateSubTab === 'rent'
                  ? 'bg-emerald-400 text-slate-950 shadow-[2px_2px_0_#0f172a]'
                  : 'bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              Rent Apartment {activeLease ? '•' : ''}
            </button>
          </div>

          {realEstateSubTab === 'rent' ? (
            <ApartmentLeasingSection
              character={character}
              onUpdateCharacter={onUpdateCharacter}
            />
          ) : (
            <>
              {incarcerated && (
                <div className="rounded-2xl border-2 border-rose-800 bg-rose-50 px-3 py-2 text-[11px] font-bold text-rose-900 flex items-center gap-2">
                  <Lock className="w-4 h-4 flex-shrink-0" />
                  <span>Buying and selling property is locked while incarcerated.</span>
                </div>
              )}
              {malformedCount > 0 && (
                <p className="text-[10px] font-bold text-amber-800">
                  {malformedCount} saved record{malformedCount === 1 ? '' : 's'} could not be read
                  and {malformedCount === 1 ? ' was' : ' were'} left unchanged.
                </p>
              )}

              <section className="flex flex-col gap-2">
                <h2 className="text-xs font-black text-slate-950">Your homes</h2>
                {owned.length === 0 ? (
                  <p className="text-[11px] font-bold text-slate-500">
                    You do not own a home yet.
                  </p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {owned.map((property) => (
                      <OwnedHomeCard
                        key={property.id}
                        property={property}
                        onOpen={() => openSelection({ kind: 'owned', propertyId: property.id })}
                      />
                    ))}
                  </div>
                )}
              </section>

              <section className="flex flex-col gap-3">
                <h2 className="text-xs font-black text-slate-950">Listings</h2>
                {TYPE_ORDER.map((type) => {
                  const listings = PROPERTY_CATALOG.filter((listing) => listing.type === type);
                  if (listings.length === 0) return null;
                  return (
                    <div key={type} className="flex flex-col gap-2">
                      <h3 className="text-[10px] font-black uppercase tracking-wide text-slate-500">
                        {TYPE_LABEL[type]}
                      </h3>
                      {listings.map((listing) => (
                        <PropertyListingCard
                          key={listing.id}
                          name={listing.name}
                          city={listing.city}
                          typeLabel={TYPE_LABEL[listing.type]}
                          price={money(listing.purchasePrice)}
                          upkeep={money(listing.annualMaintenance)}
                          imageSrc={propertyIllustration(listing.id)}
                          onOpen={() =>
                            openSelection({ kind: 'listing', catalogId: listing.id })
                          }
                        />
                      ))}
                    </div>
                  );
                })}
              </section>

              {selection ? (
                <AssetDetailSession
                  key={selectionKey}
                  selection={selection}
                  listing={selectedListing}
                  owned={selectedOwned}
                  character={character}
                  guardRef={guardRef}
                  onUpdateCharacter={onUpdateCharacter}
                  onClose={() => setSelection(null)}
                />
              ) : null}
            </>
          )}
        </>
      )}
    </div>
  );
};

const AssetDetailSession: React.FC<{
  selection: Exclude<AssetSelection, null>;
  listing: ReturnType<typeof getPropertyListing> | null;
  owned: OwnedProperty | null;
  character: CharacterProfile;
  guardRef: React.RefObject<ReturnType<typeof createTransactionGuard>>;
  onUpdateCharacter: (updated: CharacterProfile) => void;
  onClose: () => void;
}> = ({ selection, listing, owned, character, guardRef, onUpdateCharacter, onClose }) => {
  const [actionsDisabled, setActionsDisabled] = useState(false);
  const [confirmingSale, setConfirmingSale] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const incarcerated = isCurrentlyIncarcerated(character);

  const buy = (financing: 'cash' | 'mortgage') => {
    if (selection.kind !== 'listing') return;
    if (!guardRef.current.begin()) return;
    setActionsDisabled(true);
    const result = purchaseProperty(character, selection.catalogId, financing);
    if (!result.ok) {
      guardRef.current.fail();
      setActionsDisabled(false);
      setDetailError(result.reason ?? 'That purchase did not go through.');
      return;
    }
    guardRef.current.succeed();
    onUpdateCharacter(result.character);
    onClose();
  };

  const confirmSale = () => {
    if (selection.kind !== 'owned') return;
    if (!guardRef.current.begin()) return;
    setActionsDisabled(true);
    const result = sellProperty(character, selection.propertyId);
    if (!result.ok) {
      guardRef.current.fail();
      setActionsDisabled(false);
      setDetailError(result.reason ?? 'That sale did not go through.');
      return;
    }
    guardRef.current.succeed();
    onUpdateCharacter(result.character);
    onClose();
  };

  const runOwnedAction = (
    fn: () => ReturnType<typeof repairProperty>,
  ) => {
    if (selection.kind !== 'owned') return;
    if (!guardRef.current.begin()) return;
    setDetailError(null);
    setActionsDisabled(true);
    const result = fn();
    if (!result.ok) {
      guardRef.current.fail();
      setActionsDisabled(false);
      setDetailError(result.reason ?? 'Action could not be completed.');
      return;
    }
    guardRef.current.succeed();
    guardRef.current.reset();
    setActionsDisabled(false);
    setConfirmingSale(false);
    onUpdateCharacter(result.character);
  };

  const ownedCount = validProperties(character).length;
  const activeLease = getActiveApartmentLease(character);
  const housingSummary = getHousingSummary(character);
  const saleHousingWarning =
    owned !== null &&
    ownedCount === 1 &&
    !activeLease &&
    (character.age >= housingSummary.moveOutDeadlineAge ||
      housingSummary.movedOutAtAge !== null)
      ? 'Warning: Selling your only home will leave you unhoused, causing yearly Health and Happiness loss until you buy or rent another home.'
      : null;

  return (
    <PropertyDetailModal
      listing={listing ?? null}
      owned={owned}
      imageSrc={listing ? propertyIllustration(listing.id) : null}
      cash={character.cash}
      error={
        detailError ??
        (incarcerated
          ? 'Buying, selling, renting out, and renovating property is locked while incarcerated.'
          : null)
      }
      saleHousingWarning={saleHousingWarning}
      actionsDisabled={actionsDisabled}
      confirmingSale={confirmingSale}
      onClose={onClose}
      onPurchase={buy}
      onStartSale={() => setConfirmingSale(true)}
      onCancelSale={() => setConfirmingSale(false)}
      onConfirmSale={confirmSale}
      onRepair={
        owned
          ? () => runOwnedAction(() => repairProperty(character, owned.id))
          : undefined
      }
      onRenovate={
        owned
          ? () => runOwnedAction(() => renovateProperty(character, owned.id))
          : undefined
      }
      onRentOut={
        owned
          ? (tier: TenantRiskTier) =>
              runOwnedAction(() => rentOutProperty(character, owned.id, tier))
          : undefined
      }
      onEndTenantLease={
        owned
          ? () => runOwnedAction(() => endTenantLease(character, owned.id))
          : undefined
      }
    />
  );
};

const OwnedHomeCard: React.FC<{ property: OwnedProperty; onOpen: () => void }> = ({
  property,
  onOpen,
}) => {
  const mortgaged = property.mortgage !== null && property.mortgage.principal > 0;
  const condition = getPropertyCondition(property);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full text-left rounded-2xl border-2 border-slate-900 bg-white shadow-[2px_2px_0_#0f172a] overflow-hidden flex cursor-pointer hover:bg-sky-50/60"
    >
      <PropertyArtwork
        src={propertyIllustration(property.catalogId)}
        name={property.name}
        className="w-28 h-[4.5rem] flex-shrink-0 border-r-2 border-slate-900"
      />
      <div className="flex-1 min-w-0 p-2.5 flex flex-col gap-1">
        <div className="flex items-start justify-between gap-2">
          <span className="text-xs font-black text-slate-950 leading-tight">{property.name}</span>
          <span className="text-xs font-mono font-black text-slate-950 flex-shrink-0">
            {money(property.marketValue)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-1.5 flex-wrap">
          <span className="text-[10px] font-bold text-slate-500">
            {property.city} • {condition}%
          </span>
          <div className="flex items-center gap-1">
            {property.rental && (
              <Badge variant="emerald" size="xs">
                Rented ({money(property.rental.annualRent)}/yr)
              </Badge>
            )}
            <Badge variant={mortgaged ? 'sky' : 'emerald'} size="xs">
              {mortgaged ? 'Mortgage' : 'Owned'}
            </Badge>
          </div>
        </div>
      </div>
    </button>
  );
};
