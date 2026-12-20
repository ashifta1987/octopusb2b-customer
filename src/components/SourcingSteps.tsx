const steps = ["Request", "Quote", "Order", "Payment"] as const;

export function SourcingSteps({ current }: { current: typeof steps[number] }) {
  return (
    <ol data-catalogue-title="sourcing" aria-label="Sourcing process" className="sourcing-steps">
      {steps.map((label, index) => (
        <li key={label} aria-current={current === label ? "step" : undefined}>
          <span aria-hidden="true">{index + 1}</span>{label}
        </li>
      ))}
    </ol>
  );
}
