"use client";

import { AlertTriangle, Check, Pencil } from "lucide-react";

export type DraftStepId = "basics" | "story" | "media" | "publish";

export interface DraftCheckpointItem {
  id: DraftStepId;
  label: string;
  description: string;
  completed: boolean;
  hasError?: boolean;
}

interface DraftStepRailProps {
  steps: readonly DraftCheckpointItem[];
  activeStep: DraftStepId;
  onSelectStep: (step: DraftStepId) => void;
}

function InkChainConnector({ inked }: { inked: boolean }) {
  return (
    <div
      aria-hidden="true"
      className="relative flex w-6 flex-1 min-h-[36px] items-stretch justify-center py-0.5"
    >
      <svg
        viewBox="0 0 24 48"
        preserveAspectRatio="none"
        className="h-full w-6"
      >
        {inked ? (
          /* Clean flat calligraphic fountain-pen ink stroke (no glow, no circles) */
          <path
            d="M11.1 1 C10.7 12, 12.1 24, 11.2 35 C10.9 41, 11.1 45, 11.3 47 L12.7 47 C12.9 44, 13.1 39, 12.7 32 C12.0 21, 13.3 10, 12.9 1 Z"
            fill="#111827"
          />
        ) : (
          /* Light pencil sketch dash for unreached sections */
          <path
            d="M12 2 L12 46"
            fill="none"
            stroke="#D1D5DB"
            strokeWidth="1.5"
            strokeDasharray="3 4"
            strokeLinecap="round"
          />
        )}
      </svg>
    </div>
  );
}

export function DraftStepRail({
  steps,
  activeStep,
  onSelectStep,
}: DraftStepRailProps) {
  const activeIndex = Math.max(
    0,
    steps.findIndex((step) => step.id === activeStep)
  );

  return (
    <aside
      aria-label="Draft progress checkpoints"
      className="w-[44px] sm:w-[228px] lg:w-[252px] shrink-0 sticky top-24 self-start"
    >
      <div className="sm:pr-2">
        <div className="hidden sm:block border-b border-[#E5E7EB] pb-2.5 mb-4">
          <h2 className="font-serif text-[17px] font-medium tracking-[-0.01em] text-[#111827]">
            Draft chapters
          </h2>
        </div>

        <ol className="flex flex-col">
          {steps.map((step, index) => {
            const isActive = step.id === activeStep;
            const isLast = index === steps.length - 1;
            const nextStep = !isLast ? steps[index + 1] : undefined;
            const segmentInked =
              index < activeIndex ||
              (step.completed && Boolean(nextStep?.completed));

            return (
              <li
                key={step.id}
                className="relative flex items-stretch gap-0 sm:gap-3"
              >
                {/* Vertical ink spine + borderless checkpoint mark (no circles, no glow) */}
                <div className="flex w-7 shrink-0 flex-col items-center">
                  <button
                    type="button"
                    onClick={() => onSelectStep(step.id)}
                    aria-label={`Go to ${step.label}`}
                    aria-current={isActive ? "step" : undefined}
                    title={step.label}
                    className={`relative z-10 flex h-7 w-7 items-center justify-center rounded-[4px] bg-[#FAFAF9] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111827] ${
                      step.hasError
                        ? "text-[#DC2626]"
                        : isActive
                          ? "text-[#111827]"
                          : step.completed
                            ? "text-[#111827]"
                            : "text-[#9CA3AF] hover:text-[#111827]"
                    }`}
                  >
                    {isActive ? (
                      <Pencil
                        className="h-[18px] w-[18px] -rotate-12 stroke-[2.1]"
                        aria-hidden="true"
                      />
                    ) : step.hasError ? (
                      <AlertTriangle
                        className="h-4 w-4 stroke-[2]"
                        aria-hidden="true"
                      />
                    ) : step.completed ? (
                      <Check
                        className="h-4 w-4 stroke-[2.75]"
                        aria-hidden="true"
                      />
                    ) : (
                      <span
                        aria-hidden="true"
                        className="h-2 w-2 rotate-45 border-[1.5px] border-[#9CA3AF] bg-[#FAFAF9]"
                      />
                    )}
                  </button>

                  {!isLast && <InkChainConnector inked={segmentInked} />}
                </div>

                {/* Checkpoint label beside the ink spine */}
                <button
                  type="button"
                  onClick={() => onSelectStep(step.id)}
                  className={`hidden sm:block flex-1 min-w-0 text-left rounded-[6px] px-3 py-1.5 mb-3.5 transition-colors cursor-pointer ${
                    isActive
                      ? "bg-[#FFFFFF] border border-[#E5E7EB]"
                      : "border border-transparent hover:bg-[#FFFFFF]/80 hover:border-[#E5E7EB]"
                  }`}
                >
                  <p
                    className={`text-[13px] font-medium leading-snug ${
                      step.hasError
                        ? "text-[#991B1B]"
                        : isActive || step.completed
                          ? "text-[#111827]"
                          : "text-[#6B7280]"
                    }`}
                  >
                    {step.label}
                  </p>
                  <p className="mt-0.5 text-[12px] leading-snug text-[#6B7280]">
                    {step.description}
                  </p>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </aside>
  );
}
