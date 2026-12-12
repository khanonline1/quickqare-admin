// One display convention for summaries, confirmations, ledgers and exports.
export const exactCurrency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});
export const currency = exactCurrency;

export const formatDateTime = (value?: string | number | Date) => {
  if (!value) return "-";
  const date = new Date(value);
  return `${date.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })} ${date.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })}`;
};

export const formatDate = (value?: string | number | Date) => {
  if (!value) return "-";
  const date = new Date(value);
  return date.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" });
};

export const sanitize = (value: string) => value.trim();
