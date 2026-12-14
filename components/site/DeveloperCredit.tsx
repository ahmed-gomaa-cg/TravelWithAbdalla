type DeveloperCreditLabels = Record<string, string>;

export function DeveloperCredit({ labels }: { labels: DeveloperCreditLabels }) {
  return <div className="developer-credit" data-developer-credit>
    <p className="developer-credit-copy"><span>{labels.developerCreditPrefix}</span><bdi className="developer-credit-name" lang="en" dir="ltr">{labels.developerCreditName}</bdi></p>
    <nav className="developer-credit-links" aria-label={labels.developerCreditNav}>
      <a href={labels.developerCreditFacebookUrl} target="_blank" rel="noopener noreferrer">{labels.developerCreditFacebook}</a>
      <a href={labels.developerCreditLinkedInUrl} target="_blank" rel="noopener noreferrer">{labels.developerCreditLinkedIn}</a>
    </nav>
  </div>;
}
