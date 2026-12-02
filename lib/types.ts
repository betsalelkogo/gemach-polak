export type LoanStatus =
  | "pending_payment"
  | "payment_confirmed"
  | "borrowed"
  | "returned"
  | "cancelled";

export type Kashrut = "" | "בשרי" | "חלבי" | "פרווה";

export type Product = {
  id: string;
  name: string;
  details: string;
  price: number;
  kashrut: Kashrut;
  instructions: string;
  available: boolean;
  image?: string;
  createdAt: string;
};

export type Loan = {
  id: string;
  code: string;
  productId: string;
  productName: string;
  price: number;
  deposit: number;
  borrowerName: string;
  borrowerPhone: string;
  status: LoanStatus;
  startDate: string;
  endDate: string;
  reservedAt: string;
  paymentConfirmedAt?: string;
  pickedUpAt?: string;
  returnedAt?: string;
  returnPhoto?: string;
};

export type Settings = {
  gemachName: string;
  dedication: string;
  phone: string;
  area: string;
  contactName: string;
  usageNote: string;
  deposit: number;
  payboxLink: string;
  adminPasswordHash: string;
  sessionVersion: number;
};

export type Db = {
  products: Product[];
  loans: Loan[];
  settings: Settings;
};

export type BookedRange = {
  startDate: string;
  endDate: string;
};

export type PublicProduct = Product & {
  state: "available" | "pending_payment" | "payment_confirmed" | "borrowed" | "unavailable";
  canReserve: boolean;
  booked: BookedRange[];
};
