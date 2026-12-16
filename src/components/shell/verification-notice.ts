export function verificationNotice(status: string, owner: boolean) {
  if (status === "verified") return null;
  if (status === "setup") return {
    title: "Set up your company", body: "Add your company details before starting verification.",
    href: "/settings#company", link: "Company settings",
  };
  if (status === "multiple") return {
    title: "Choose a company", body: "Each company has its own verification record.",
    href: "/verification", link: "Choose company",
  };
  if (status === "suspended") return {title:"Verification suspended",body:"Business actions are paused. Review the status and contact support.",href:"/verification",link:"View status"};
  if (status === "expired" || status === "draft") return {
    title:status==="expired" ? "Verification expired" : "Verification draft",
    body:owner ? "Complete the details and provide valid documents for manual review." : "Your company owner can complete verification.",
    href:"/verification",link:owner ? status==="expired" ? "Renew verification" : "Continue draft" : "View status",
  };
  const pending = status === "submitted" || status === "in_review";
  const correction = status === "more_info" || status === "rejected";
  if (!pending && !correction && status !== "not_started") return {
    title: "Verification status unavailable", body: "Reload the page or contact support if this continues.",
    href: "/verification", link: "Check status",
  };
  const title = status === "rejected" ? "Verification declined" :
    correction ? "More information requested" :
    pending ? "Verification pending" : "Verify your business";
  const body = pending ? "Your documents are awaiting a decision from an Octopus representative. No further submission is needed." :
    !owner ? "Ask your company owner to complete business verification." :
    correction ? "Check the reviewer’s feedback and resubmit your details and documents." :
    "Submit your company details and certificates for manual review.";
  const link = pending || !owner ? "View status" : correction ? "Review feedback" : "Start verification";
  return { title, body, link, href: "/verification" };
}
