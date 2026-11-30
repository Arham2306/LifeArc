import React, { useState } from 'react';
import {
  ArrowDownUp,
  BadgeDollarSign,
  Landmark,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { ActionOutcomeModal } from '../../../components/ui/ActionOutcomeModal';
import { Badge } from '../../../components/ui/Badge';
import { CartoonButton } from '../../../components/ui/CartoonButton';
import type { CharacterProfile } from '../../../types/game';
import {
  evaluateFinancingEligibility,
  isCurrentlyIncarcerated,
} from '../../crime/services/crimeSelectors';
import { repayStudentLoan } from '../../education/services/educationService';
import {
  CD_TIERS,
  MAX_ACTIVE_CDS,
  MAX_ACTIVE_PERSONAL_LOANS,
  PERSONAL_LOAN_TIERS,
  SAVINGS_ANNUAL_APY,
  computeScheduledLoanAnnualPayment,
} from '../data/bankingCatalog';
import {
  activateSavingsAccount,
  applyForPersonalLoan,
  breakCertificateOfDeposit,
  depositToSavings,
  getPlayerCreditSummary,
  openCertificateOfDeposit,
  repayPersonalLoan,
  withdrawFromSavings,
} from '../services/bankingService';
import {
  estimateAnnualPassiveIncome,
  getSanitizedFinanceState,
} from '../services/financeSelectors';
import type { FinanceActionResult } from '../types';

type BankingSubTab = 'savings_cds' | 'loans';

interface BankingViewProps {
  character: CharacterProfile;
  onUpdateCharacter: (updated: CharacterProfile) => void;
}

interface OutcomeState {
  title: string;
  message: string;
  succeeded: boolean;
}

function money(amount: number): string {
  return `$${Math.round(amount).toLocaleString()}`;
}

export const BankingView: React.FC<BankingViewProps> = ({
  character,
  onUpdateCharacter,
}) => {
  const [subTab, setSubTab] = useState<BankingSubTab>('savings_cds');
  const [transferAmountInput, setTransferAmountInput] = useState('1000');
  const [cdAmounts, setCdAmounts] = useState<Record<string, string>>({
    cd_1y: '2500',
    cd_3y: '5000',
    cd_5y: '10000',
  });
  const [confirmBreakCdId, setConfirmBreakCdId] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<OutcomeState | null>(null);

  const incarcerated = isCurrentlyIncarcerated(character);
  const finance = getSanitizedFinanceState(character);
  const studentDebt = Math.max(0, Math.round(character.education?.studentDebt ?? 0));
  const creditSummary = getPlayerCreditSummary(character);
  const annualPassive = estimateAnnualPassiveIncome(character);
  const parsedTransfer = Math.max(0, Math.round(Number(transferAmountInput) || 0));

  const applyResult = (title: string, res: FinanceActionResult) => {
    if (res.ok) {
      onUpdateCharacter(res.character);
    }
    setOutcome({
      title,
      message: res.ok
        ? (res.message ?? 'Transaction completed.')
        : (res.reason ?? 'Transaction could not be completed.'),
      succeeded: res.ok,
    });
  };

  const standingVariant: Record<
    typeof creditSummary.standing,
    'emerald' | 'sky' | 'amber' | 'rose'
  > = {
    excellent: 'emerald',
    good: 'sky',
    fair: 'amber',
    poor: 'rose',
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Sub-tabs */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setSubTab('savings_cds')}
          className={`px-3 py-2 rounded-xl border-2 border-slate-900 text-xs font-black transition-all cursor-pointer ${
            subTab === 'savings_cds'
              ? 'bg-emerald-400 text-slate-950 shadow-[2px_2px_0_#0f172a]'
              : 'bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          Savings &amp; CDs
        </button>
        <button
          type="button"
          onClick={() => setSubTab('loans')}
          className={`px-3 py-2 rounded-xl border-2 border-slate-900 text-xs font-black transition-all cursor-pointer ${
            subTab === 'loans'
              ? 'bg-amber-400 text-slate-950 shadow-[2px_2px_0_#0f172a]'
              : 'bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          Loans {finance.loans.length + (studentDebt > 0 ? 1 : 0) > 0 ? `(${finance.loans.length + (studentDebt > 0 ? 1 : 0)})` : ''}
        </button>
      </div>

      {incarcerated && (
        <div className="rounded-2xl border-2 border-rose-800 bg-rose-50 px-3 py-2.5 flex items-center gap-2 text-[11px] font-bold text-rose-900">
          <Lock className="w-4 h-4 flex-shrink-0" />
          <span>New deposits, withdrawals, CDs, and loans are locked while incarcerated.</span>
        </div>
      )}

      {subTab === 'savings_cds' ? (
        <div className="flex flex-col gap-3">
          {/* High-Yield Savings Account Card */}
          <div className="rounded-2xl border-2 border-slate-900 bg-white p-3.5 shadow-[2px_3px_0_#0f172a] flex flex-col gap-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl border-2 border-slate-900 bg-emerald-300 flex items-center justify-center">
                  <Landmark className="w-4 h-4 text-slate-950 stroke-[2.5]" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-950 leading-tight">
                    High-Yield Savings
                  </h3>
                  <p className="text-[11px] font-bold text-slate-500">
                    {(SAVINGS_ANNUAL_APY * 100).toFixed(2)}% APY paid yearly on Age Up
                  </p>
                </div>
              </div>
              <Badge variant={finance.savingsAccountActive ? 'emerald' : 'slate'} size="xs">
                {finance.savingsAccountActive ? 'APY Active' : 'Inactive'}
              </Badge>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="rounded-xl border-2 border-slate-200 bg-slate-50 p-2">
                <div className="text-[10px] font-black uppercase text-slate-400">Wallet Cash</div>
                <div className="font-mono font-black text-slate-950 mt-0.5">
                  {money(character.cash)}
                </div>
              </div>
              <div className="rounded-xl border-2 border-slate-200 bg-slate-50 p-2">
                <div className="text-[10px] font-black uppercase text-slate-400">Bank Savings</div>
                <div className="font-mono font-black text-emerald-800 mt-0.5">
                  {money(character.bankBalance)}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] font-bold text-slate-600 px-1">
              <span>Est. annual savings &amp; CD interest</span>
              <span className="font-mono font-black text-emerald-700">
                +{money(annualPassive)}/yr
              </span>
            </div>

            {!finance.savingsAccountActive && (
              <CartoonButton
                variant="emerald"
                size="sm"
                fullWidth
                disabled={incarcerated}
                onClick={() =>
                  applyResult('High-Yield Savings', activateSavingsAccount(character))
                }
              >
                Activate 4.25% APY Savings
              </CartoonButton>
            )}

            <div className="flex flex-col gap-2 pt-1 border-t border-slate-200">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-black uppercase text-slate-500 flex items-center gap-1">
                  <ArrowDownUp className="w-3 h-3" /> Transfer Amount
                </span>
                <div className="flex gap-1">
                  {[
                    { label: '$500', val: 500 },
                    { label: '$2.5k', val: 2500 },
                    { label: '50% Cash', val: Math.max(100, Math.round(character.cash * 0.5)) },
                    { label: 'Max Cash', val: Math.max(0, Math.round(character.cash)) },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      disabled={incarcerated}
                      onClick={() => setTransferAmountInput(String(preset.val))}
                      className="px-2 py-0.5 rounded-lg border border-slate-900 bg-slate-100 hover:bg-slate-200 text-[10px] font-black text-slate-900 cursor-pointer disabled:opacity-50"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <input
                type="number"
                min={1}
                step={100}
                value={transferAmountInput}
                onChange={(e) => setTransferAmountInput(e.target.value)}
                disabled={incarcerated}
                aria-label="Savings transfer amount"
                className="w-full rounded-xl border-2 border-slate-900 px-3 py-1.5 text-xs font-mono font-bold text-slate-950 bg-white"
              />

              <div className="grid grid-cols-2 gap-2">
                <CartoonButton
                  variant="emerald"
                  size="sm"
                  fullWidth
                  disabled={incarcerated || parsedTransfer <= 0}
                  onClick={() =>
                    applyResult('Savings Deposit', depositToSavings(character, parsedTransfer))
                  }
                >
                  Deposit
                </CartoonButton>
                <CartoonButton
                  variant="white"
                  size="sm"
                  fullWidth
                  disabled={incarcerated || parsedTransfer <= 0}
                  onClick={() =>
                    applyResult(
                      'Savings Withdrawal',
                      withdrawFromSavings(character, parsedTransfer),
                    )
                  }
                >
                  Withdraw
                </CartoonButton>
              </div>
            </div>
          </div>

          {/* Active Certificates of Deposit */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-black text-slate-950">
                Active Certificates of Deposit
              </h3>
              <span className="text-[10px] font-bold text-slate-500">
                {finance.cds.length} of {MAX_ACTIVE_CDS}
              </span>
            </div>

            {finance.cds.length === 0 ? (
              <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-3 text-[11px] font-bold text-slate-500">
                No active CDs yet. Lock spare wallet cash below for guaranteed higher APY.
              </div>
            ) : (
              finance.cds.map((cd) => {
                const projected = Math.round(cd.principal * Math.pow(1 + cd.apy, cd.termYears));
                const confirming = confirmBreakCdId === cd.id;
                return (
                  <div
                    key={cd.id}
                    className="rounded-2xl border-2 border-slate-900 bg-white p-3 shadow-[2px_2px_0_#0f172a] flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-black text-slate-950">{cd.label}</div>
                        <div className="text-[10px] font-bold text-slate-500">
                          {(cd.apy * 100).toFixed(1)}% APY • {cd.yearsRemaining} yr
                          {cd.yearsRemaining === 1 ? '' : 's'} left
                        </div>
                      </div>
                      <Badge variant="sky" size="xs">
                        {money(cd.principal)} → {money(projected)}
                      </Badge>
                    </div>
                    {confirming ? (
                      <div className="grid grid-cols-2 gap-2">
                        <CartoonButton
                          variant="rose"
                          size="sm"
                          fullWidth
                          disabled={incarcerated}
                          onClick={() => {
                            setConfirmBreakCdId(null);
                            applyResult(
                              'Break CD Early',
                              breakCertificateOfDeposit(character, cd.id),
                            );
                          }}
                        >
                          Confirm (-5% Penalty)
                        </CartoonButton>
                        <CartoonButton
                          variant="white"
                          size="sm"
                          fullWidth
                          onClick={() => setConfirmBreakCdId(null)}
                        >
                          Cancel
                        </CartoonButton>
                      </div>
                    ) : (
                      <CartoonButton
                        variant="white"
                        size="sm"
                        fullWidth
                        disabled={incarcerated}
                        onClick={() => setConfirmBreakCdId(cd.id)}
                      >
                        Break Early (-5% Principal Penalty)
                      </CartoonButton>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Open New CD Tiers */}
          <div className="flex flex-col gap-2">
            <h3 className="text-xs font-black text-slate-950">Open a New CD</h3>
            {CD_TIERS.map((tier) => {
              const amountVal = Math.max(0, Math.round(Number(cdAmounts[tier.id] ?? 0) || 0));
              const projectedPayout = Math.round(
                amountVal * Math.pow(1 + tier.apy, tier.termYears),
              );
              return (
                <div
                  key={tier.id}
                  className="rounded-2xl border-2 border-slate-900 bg-white p-3 shadow-[2px_2px_0_#0f172a] flex flex-col gap-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-black text-slate-950">{tier.label}</div>
                      <p className="text-[11px] font-bold text-slate-500 mt-0.5">
                        {tier.description}
                      </p>
                    </div>
                    <Badge variant="emerald" size="xs">
                      {(tier.apy * 100).toFixed(1)}% APY
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between text-[10px] font-bold text-slate-500">
                    <span>Min {money(tier.minAmount)}</span>
                    <span>
                      Maturity Est:{' '}
                      <strong className="font-mono text-slate-900">
                        {money(projectedPayout)}
                      </strong>
                    </span>
                  </div>

                  <div className="flex gap-2 items-center">
                    <input
                      type="number"
                      min={tier.minAmount}
                      step={500}
                      value={cdAmounts[tier.id] ?? String(tier.minAmount)}
                      onChange={(e) =>
                        setCdAmounts((prev) => ({ ...prev, [tier.id]: e.target.value }))
                      }
                      disabled={incarcerated}
                      aria-label={`${tier.label} deposit amount`}
                      className="flex-1 min-w-0 rounded-xl border-2 border-slate-900 px-2.5 py-1.5 text-xs font-mono font-bold text-slate-950"
                    />
                    <CartoonButton
                      variant="sky"
                      size="sm"
                      disabled={incarcerated || finance.cds.length >= MAX_ACTIVE_CDS}
                      onClick={() =>
                        applyResult(
                          'Open CD',
                          openCertificateOfDeposit(character, tier.id, amountVal),
                        )
                      }
                    >
                      Open CD
                    </CartoonButton>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {/* Credit Standing Card */}
          <div className="rounded-2xl border-2 border-slate-900 bg-white p-3.5 shadow-[2px_3px_0_#0f172a] flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl border-2 border-slate-900 bg-sky-300 flex items-center justify-center">
                  <ShieldCheck className="w-4 h-4 text-slate-950 stroke-[2.5]" />
                </div>
                <div>
                  <h3 className="text-xs font-black text-slate-950">Credit Profile</h3>
                  <p className="text-[10px] font-bold text-slate-500">
                    Used across loans &amp; mortgages
                  </p>
                </div>
              </div>
              <Badge variant={standingVariant[creditSummary.standing]} size="xs">
                {creditSummary.standing.toUpperCase()}
              </Badge>
            </div>
            <div className="grid grid-cols-3 gap-2 text-[10px] font-bold text-slate-600 pt-1">
              <div>
                <div>Total Debt</div>
                <div className="font-mono text-slate-950">
                  {money(creditSummary.personalLiabilities)}
                </div>
              </div>
              <div>
                <div>Income/yr</div>
                <div className="font-mono text-slate-950">
                  {money(creditSummary.annualUnderwritingIncome)}
                </div>
              </div>
              <div>
                <div>Missed Pmts</div>
                <div className="font-mono text-slate-950">{creditSummary.missedPayments}</div>
              </div>
            </div>
          </div>

          {/* Active Personal Loans */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-black text-slate-950">Active Personal Loans</h3>
              <span className="text-[10px] font-bold text-slate-500">
                {finance.loans.length} of {MAX_ACTIVE_PERSONAL_LOANS}
              </span>
            </div>

            {finance.loans.length === 0 ? (
              <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-3 text-[11px] font-bold text-slate-500">
                You currently have no personal loans.
              </div>
            ) : (
              finance.loans.map((loan) => {
                const quarterPay = Math.max(1, Math.min(loan.principal, Math.round(loan.principal * 0.25)));
                return (
                  <div
                    key={loan.id}
                    className="rounded-2xl border-2 border-slate-900 bg-white p-3 shadow-[2px_2px_0_#0f172a] flex flex-col gap-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-black text-slate-950">{loan.label}</div>
                        <div className="text-[10px] font-bold text-slate-500">
                          {(loan.apr * 100).toFixed(0)}% APR • {money(loan.annualPayment)}/yr •{' '}
                          {loan.yearsRemaining}y left
                        </div>
                      </div>
                      <Badge variant="amber" size="xs">
                        Bal {money(loan.principal)}
                      </Badge>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <CartoonButton
                        variant="white"
                        size="sm"
                        fullWidth
                        disabled={incarcerated || character.cash < quarterPay}
                        onClick={() =>
                          applyResult(
                            'Loan Payment',
                            repayPersonalLoan(character, loan.id, quarterPay),
                          )
                        }
                      >
                        Pay {money(quarterPay)}
                      </CartoonButton>
                      <CartoonButton
                        variant="emerald"
                        size="sm"
                        fullWidth
                        disabled={incarcerated || character.cash < loan.principal}
                        onClick={() =>
                          applyResult(
                            'Pay Off Loan',
                            repayPersonalLoan(character, loan.id, loan.principal),
                          )
                        }
                      >
                        Pay Off ({money(loan.principal)})
                      </CartoonButton>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {studentDebt > 0 && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-black text-slate-950">Student Loans</h3>
                <Badge variant="amber" size="xs">
                  Bal {money(studentDebt)}
                </Badge>
              </div>
              <div className="rounded-2xl border-2 border-slate-900 bg-white p-3 shadow-[2px_2px_0_#0f172a] flex flex-col gap-2">
                <p className="text-[11px] font-bold text-slate-600 leading-snug">
                  Pay down your student loan early from wallet cash, or repay automatically via paychecks while employed.
                </p>
                {(() => {
                  const quarterStudentPay = Math.max(1, Math.min(studentDebt, Math.round(studentDebt * 0.25)));
                  return (
                    <div className="grid grid-cols-2 gap-2">
                      <CartoonButton
                        variant="white"
                        size="sm"
                        fullWidth
                        disabled={incarcerated || character.cash < quarterStudentPay}
                        onClick={() => {
                          const res = repayStudentLoan(character, quarterStudentPay);
                          applyResult(res.outcome.title, {
                            ...res,
                            message: res.outcome.message,
                          });
                        }}
                      >
                        Pay {money(quarterStudentPay)}
                      </CartoonButton>
                      <CartoonButton
                        variant="emerald"
                        size="sm"
                        fullWidth
                        disabled={incarcerated || character.cash < studentDebt}
                        onClick={() => {
                          const res = repayStudentLoan(character, studentDebt);
                          applyResult(res.outcome.title, {
                            ...res,
                            message: res.outcome.message,
                          });
                        }}
                      >
                        Pay Off ({money(studentDebt)})
                      </CartoonButton>
                    </div>
                  );
                })()}
              </div>
            </div>
          )}

          {/* Available Personal Loan Offers */}
          <div className="flex flex-col gap-2">
            <h3 className="text-xs font-black text-slate-950">Loan Offers</h3>
            {PERSONAL_LOAN_TIERS.map((tier) => {
              const eligibility = evaluateFinancingEligibility(
                character,
                'personal_loan',
                tier.amount,
              );
              const annualEst = computeScheduledLoanAnnualPayment(
                tier.amount,
                tier.apr,
                tier.termYears,
              );
              const atCap = finance.loans.length >= MAX_ACTIVE_PERSONAL_LOANS;
              const disabled = incarcerated || atCap || !eligibility.eligible;

              return (
                <div
                  key={tier.id}
                  className="rounded-2xl border-2 border-slate-900 bg-white p-3 shadow-[2px_2px_0_#0f172a] flex flex-col gap-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-xl border-2 border-slate-900 bg-amber-300 flex items-center justify-center flex-shrink-0">
                        <BadgeDollarSign className="w-4 h-4 text-slate-950 stroke-[2.5]" />
                      </div>
                      <div>
                        <div className="text-xs font-black text-slate-950">{tier.label}</div>
                        <div className="text-[10px] font-bold text-slate-500">
                          {money(tier.amount)} • {(tier.apr * 100).toFixed(0)}% APR • {tier.termYears}y
                        </div>
                      </div>
                    </div>
                    <span className="text-[10px] font-mono font-black text-slate-700">
                      ~{money(annualEst)}/yr
                    </span>
                  </div>

                  <p className="text-[11px] font-bold text-slate-600">{tier.description}</p>

                  {!eligibility.eligible && eligibility.reason && (
                    <div className="rounded-xl border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-[10px] font-bold text-rose-800">
                      {eligibility.reason}
                    </div>
                  )}

                  <CartoonButton
                    variant={disabled ? 'slate' : 'amber'}
                    size="sm"
                    fullWidth
                    disabled={disabled}
                    onClick={() =>
                      applyResult('Loan Application', applyForPersonalLoan(character, tier.id))
                    }
                  >
                    {atCap ? `Max ${MAX_ACTIVE_PERSONAL_LOANS} Active Loans` : `Borrow ${money(tier.amount)}`}
                  </CartoonButton>
                </div>
              );
            })}
          </div>
        </div>
      )}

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
