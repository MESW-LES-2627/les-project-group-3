// Small helpers shared by the auth emails (password reset, email confirmation).

// "1 hour", "24 hours", "30 minutes": how long a link in an email stays valid.
export function formatExpiry(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes >= 60 && minutes % 60 === 0) {
    const hours = minutes / 60;
    return hours === 1 ? "1 hour" : `${hours} hours`;
  }
  return minutes === 1 ? "1 minute" : `${minutes} minutes`;
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

// "Hi Bruno," or "Hi," when the name is blank.
export function greetingFor(name: string): string {
  return name.trim() ? `Hi ${name.trim()},` : "Hi,";
}
