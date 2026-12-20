const paths = {
  dropshipping: ["Sample", "Checkout", "Status"],
  turnkey: ["Enquiry", "Quote", "Invoice"],
} as const;

export function CommerceSteps({ journey, current }: {
  journey: keyof typeof paths;
  current: 0 | 1 | 2;
}) {
  return (
    <ol className="commerce-steps" aria-label={journey === "turnkey" ? "Project process" : "Sample order process"}>
      {paths[journey].map((label, index) => (
        <li key={label} aria-current={current === index ? "step" : undefined}>
          <span aria-hidden="true">{index + 1}</span>{label}
        </li>
      ))}
    </ol>
  );
}
