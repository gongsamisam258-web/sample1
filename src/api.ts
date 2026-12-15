import { projectId, publicAnonKey } from "../utils/supabase/info";

const authUrl = `https://${projectId}.supabase.co/auth/v1`;
const apiUrl = `https://${projectId}.supabase.co/functions/v1/make-server-c44276a8`;

export type Session = {
  access_token: string;
  refresh_token: string;
  expires_at?: number;
  user: { id: string; email: string };
};

export type Profile = {
  id: string;
  email: string;
  name: string;
  phone?: string;
  role: "member" | "admin";
  status: "active" | "blocked";
  createdAt: string;
};

export type Room = {
  id: string;
  name: string;
  price: number;
  capacity: number;
  active: boolean;
};

export type Booking = {
  id: string;
  roomId: string;
  roomName: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  guests: number;
  total: number;
  status: string;
  paymentStatus: string;
  transactionId: string;
  guestName?: string;
  guestEmail?: string;
  createdAt: string;
};

export type Rule = {
  id: string;
  roomId: string;
  type: "price" | "closed";
  startDate: string;
  endDate: string;
  adjustment: number;
  minNights: number;
  active: boolean;
  label: string;
};

const storageKey = "casa-del-aya-session";

export const getSession = (): Session | null => {
  try {
    return JSON.parse(localStorage.getItem(storageKey) || "null");
  } catch {
    return null;
  }
};

export const saveSession = (session: Session | null) => {
  if (session) localStorage.setItem(storageKey, JSON.stringify(session));
  else localStorage.removeItem(storageKey);
};

const authFetch = async (path: string, init: RequestInit) => {
  const response = await fetch(`${authUrl}${path}`, {
    ...init,
    headers: { apikey: publicAnonKey, "Content-Type": "application/json", ...init.headers },
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const code = data?.code ?? data?.error_code;
    if (code === "email_not_confirmed") throw new Error("가입 확인 메일의 링크를 누른 뒤 다시 로그인해 주세요.");
    if (code === "invalid_credentials") throw new Error("이메일 또는 비밀번호가 올바르지 않습니다. 등록된 계정인지 확인해 주세요.");
    throw new Error(data?.msg || data?.error_description || data?.message || "인증 요청에 실패했습니다.");
  }
  return data;
};

export const signUp = async (email: string, password: string, name: string, phone: string) => {
  const data = await authFetch("/signup", {
    method: "POST",
    body: JSON.stringify({ email, password, data: { name, phone } }),
  });
  if (data.access_token) saveSession(data);
  return data;
};

export const signIn = async (email: string, password: string) => {
  const data = await authFetch("/token?grant_type=password", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  saveSession(data);
  return data as Session;
};

export const signOut = () => saveSession(null);

export const api = async <T>(path: string, init: RequestInit = {}): Promise<T> => {
  // The deployed gateway accepts the legacy anon JWT for public routes.
  const token = getSession()?.access_token || (publicAnonKey.startsWith("eyJ") ? publicAnonKey : undefined);
  const response = await fetch(`${apiUrl}${path}`, {
    ...init,
    headers: {
      apikey: publicAnonKey,
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 404 && (data?.code === "NOT_FOUND" || !data)) {
      throw new Error("사이트 API 경로를 찾을 수 없습니다. Make 설정에서 최신 Supabase Edge Function을 재배포해 주세요.");
    }
    if (response.status >= 500) {
      throw new Error("사이트 서버에서 요청을 처리하지 못했습니다. Supabase SQL 적용 여부와 Edge Function 로그를 확인해 주세요.");
    }
    throw new Error(data?.error || data?.message || "요청을 처리하지 못했습니다.");
  }
  return data;
};
