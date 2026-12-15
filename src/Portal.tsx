import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  api,
  Booking,
  getSession,
  Profile,
  Room,
  Rule,
  signIn,
  signOut,
  signUp,
} from "./api";

type View = "closed" | "auth" | "account" | "admin";
type Dashboard = {
  profiles: Profile[];
  bookings: Booking[];
  rooms: Room[];
  rules: Rule[];
  content: Record<string, string>;
};

const money = (value: number) => `${Number(value || 0).toLocaleString("ko-KR")}원`;

const authModes = [
  { id: "login", label: "로그인" },
  { id: "signup", label: "회원가입" },
  { id: "admin", label: "최초 관리자 등록" },
] as const;

const adminSections = [
  { id: "bookings", label: "예약", heading: "예약 목록" },
  { id: "members", label: "회원", heading: "회원 목록" },
  { id: "rooms", label: "객실", heading: "객실 정보" },
  { id: "rules", label: "일정 조건", heading: "일정 조건" },
  { id: "content", label: "이미지", heading: "이미지 설정" },
] as const;

export default function Portal({ brandName }: { brandName: string }) {
  const [view, setView] = useState<View>("closed");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [tab, setTab] = useState("bookings");
  const [authMode, setAuthMode] = useState<"login" | "signup" | "admin">("login");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const setupWithSession = authMode === "admin" && profile && getSession();

  const loadProfile = useCallback(async () => {
    if (!getSession()) {
      setProfile(null);
      return null;
    }
    const next = await api<Profile>("/me");
    setProfile(next);
    return next;
  }, []);

  const loadBookings = useCallback(async () => {
    setBookings(await api<Booking[]>("/bookings/mine"));
  }, []);

  const loadAdmin = useCallback(async () => {
    setDashboard(await api<Dashboard>("/admin/dashboard"));
  }, []);

  useEffect(() => {
    void loadProfile().catch(() => setProfile(null));
    const open = (event: Event) => {
      const detail = (event as CustomEvent).detail || "auth";
      setMessage("");
      if (!getSession()) {
        setAuthMode(detail === "admin" ? "admin" : "login");
        setView("auth");
        return;
      }
      void loadProfile().then((next) => {
        if (detail === "admin" && next?.role !== "admin") {
          setAuthMode("admin");
          setView("auth");
        } else {
          setView(next?.role === "admin" ? "admin" : "account");
        }
      }).catch((error) => {
        setProfile(null);
        setAuthMode("login");
        setView("auth");
        setMessage(error instanceof Error ? error.message : "계정 정보를 불러오지 못했습니다.");
      });
    };
    window.addEventListener("casa:portal", open);
    return () => window.removeEventListener("casa:portal", open);
  }, [loadProfile]);

  useEffect(() => {
    if (view === "account") loadBookings().catch((error) => setMessage(error.message));
    if (view === "admin") loadAdmin().catch((error) => setMessage(error.message));
  }, [view, loadBookings, loadAdmin]);

  const authenticate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    const form = new FormData(event.currentTarget);
    try {
      if (authMode === "signup") {
        const result = await signUp(
          String(form.get("email")),
          String(form.get("password")),
          String(form.get("name")),
          String(form.get("phone")),
        );
        if (!result.access_token) {
          setMessage("가입 확인 메일을 보냈습니다. 이메일 인증 후 로그인해 주세요.");
          setAuthMode("login");
          return;
        }
      } else if (!setupWithSession) {
        await signIn(String(form.get("email")), String(form.get("password")));
      }
      let next = await api<Profile>("/me");
      setProfile(next);
      if (authMode === "admin" && next.role !== "admin") {
        next = await api<Profile>("/bootstrap-admin", {
          method: "POST",
          body: JSON.stringify({ code: form.get("code") }),
        });
      }
      setProfile(next);
      window.dispatchEvent(new Event("casa:auth-changed"));
      setView(next.role === "admin" ? "admin" : "account");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "로그인에 실패했습니다.");
    } finally {
      setBusy(false);
    }
  };

  const cancelBooking = async (id: string) => {
    if (!confirm("예약을 취소하고 데모 결제를 환불 처리할까요?")) return;
    setBusy(true);
    try {
      await api(`/bookings/${id}/cancel`, { method: "POST" });
      await loadBookings();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "취소하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  };

  const saveDashboard = async (section: "rooms" | "rules" | "content") => {
    if (!dashboard) return;
    setBusy(true);
    setMessage("");
    try {
      const value = dashboard[section];
      await api(`/admin/${section}`, { method: "PUT", body: JSON.stringify(value) });
      setMessage("변경사항을 저장했습니다.");
      window.dispatchEvent(new Event("casa:content-changed"));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "저장하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  };

  const updateProfile = async (item: Profile, patch: Partial<Profile>) => {
    await api(`/admin/profiles/${item.id}`, { method: "PATCH", body: JSON.stringify(patch) });
    await loadAdmin();
  };

  const updateBooking = async (item: Booking, status: string) => {
    await api(`/admin/bookings/${item.id}`, { method: "PATCH", body: JSON.stringify({ status }) });
    await loadAdmin();
  };

  const close = () => {
    setView("closed");
    setMessage("");
  };

  if (view === "closed") return null;

  return (
    <div className="portal-layer" role="dialog" aria-modal="true" aria-label="회원 및 관리자 메뉴">
      <button className="portal-backdrop" onClick={close} aria-label="닫기" />
      <div className={`portal-panel ${view === "admin" ? "wide" : view === "auth" ? "auth-panel" : ""}`}>
        <div className="portal-top">
          <div>
            <small lang="en">{brandName}</small>
            <h2 lang={view === "admin" ? undefined : "en"}>{view === "auth" ? "MEMBER ACCESS" : view === "admin" ? "관리자 페이지" : "MY STAY"}</h2>
          </div>
          <button className="portal-close" onClick={close} aria-label="닫기">×</button>
        </div>

        {view === "auth" && (
          <div className="auth-wrap">
            <div className="auth-tabs" role="group" aria-label="회원 인증 메뉴">
              {authModes.map(({ id, label }) => (
                <button key={id} className={authMode === id ? "active" : ""} aria-pressed={authMode === id} onClick={() => setAuthMode(id)}>
                  {label}
                </button>
              ))}
            </div>
            <form className="portal-form" onSubmit={authenticate}>
              {authMode === "signup" && (
                <>
                  <label>이름<input required name="name" autoComplete="name" /></label>
                  <label>연락처<input name="phone" autoComplete="tel" placeholder="010-0000-0000" /></label>
                </>
              )}
              {!setupWithSession && (
                <>
                  <label>이메일<input required name="email" type="email" autoComplete="email" /></label>
                  <label>비밀번호<input required minLength={authMode === "signup" ? 8 : undefined} name="password" type="password" autoComplete={authMode === "signup" ? "new-password" : "current-password"} /></label>
                </>
              )}
              {authMode === "admin" && (
                <>
                  <p className="portal-message">관리자 등록이 끝났다면 일반 로그인 탭을 이용하세요. 최초 등록에는 이메일 인증을 완료한 계정과 설정 코드가 필요합니다.</p>
                  <label>최초 관리자 설정 코드<input required name="code" type="password" autoComplete="off" /></label>
                </>
              )}
              <button className="portal-primary" disabled={busy}>{busy ? "처리 중..." : authMode === "signup" ? "가입하기" : authMode === "admin" ? "관리자 등록" : "로그인"}</button>
            </form>
          </div>
        )}

        {view === "account" && profile && (
          <div className="account-wrap">
            <div className="profile-card">
              <div><small>MEMBER</small><h3>{profile.name}님</h3><p>{profile.email}</p></div>
              <div className="profile-actions">
                {profile.role === "admin"
                  ? <button onClick={() => setView("admin")}>관리자 페이지</button>
                  : <button onClick={() => { setMessage(""); setAuthMode("admin"); setView("auth"); }}>최초 관리자 등록</button>}
                <button onClick={() => { signOut(); setProfile(null); close(); window.dispatchEvent(new Event("casa:auth-changed")); }}>로그아웃</button>
              </div>
            </div>
            <h3 className="portal-section-title">예약 내역</h3>
            <div className="booking-list">
              {!bookings.length && <p className="empty">아직 예약 내역이 없습니다.</p>}
              {bookings.map((item) => (
                <article className="booking-row" key={item.id}>
                  <div><small>{item.status.toUpperCase()}</small><h4>{item.roomId} · {item.roomName}</h4><p>{item.checkIn} — {item.checkOut} · {item.nights}박 · {item.guests}명</p></div>
                  <div><strong>{money(item.total)}</strong><span>{item.paymentStatus}</span>{item.status !== "cancelled" && <button disabled={busy} onClick={() => cancelBooking(item.id)}>예약 취소</button>}</div>
                </article>
              ))}
            </div>
          </div>
        )}

        {view === "admin" && dashboard && (
          <div className="admin-wrap">
            <h3 className="mt-6 text-lg font-semibold">통계 요약</h3>
            <div className="admin-summary">
              <div><span>MEMBERS</span><strong>{dashboard.profiles.length}</strong></div>
              <div><span>BOOKINGS</span><strong>{dashboard.bookings.length}</strong></div>
              <div><span>REVENUE · DEMO</span><strong>{money(dashboard.bookings.filter((item) => item.status !== "cancelled").reduce((sum, item) => sum + item.total, 0))}</strong></div>
            </div>
            <nav className="admin-tabs" aria-label="관리자 메뉴">
              {adminSections.map(({ id, label }) => (
                <button className={tab === id ? "active" : ""} key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>
                  {label}
                </button>
              ))}
            </nav>
            <h3 className="mb-3 text-lg font-semibold">{adminSections.find((section) => section.id === tab)?.heading}</h3>

            {tab === "bookings" && <div className="admin-table">
              {dashboard.bookings.map((item) => (
                <div className="admin-row" key={item.id}>
                  <div>
                    <strong>{item.roomId}</strong>
                    <small>{item.checkIn} · {item.guestName}<br />{item.guestEmail}</small>
                  </div>
                  <div>
                    <span>{money(item.total)}</span>
                    {(item.paymentStatus === "demo_paid" || item.paymentStatus === "demo_refunded") && (
                      <span className="self-start rounded-full bg-[#ebe5d9] px-2.5 py-0.5 text-xs font-medium text-[#5c492e]">
                        {item.paymentStatus === "demo_refunded" ? "데모 환불" : "데모 결제"}
                      </span>
                    )}
                  </div>
                  <select aria-label={`${item.roomId} ${item.checkIn} 예약 상태`} value={item.status} onChange={(e) => updateBooking(item, e.target.value)}>
                    <option value="confirmed">예약확정</option><option value="checked_in">체크인</option><option value="completed">완료</option><option value="cancelled">취소</option>
                  </select>
                </div>
              ))}
              {!dashboard.bookings.length && <p className="px-1 py-4">아직 예약이 없습니다.</p>}
            </div>}

            {tab === "members" && <div className="admin-table">
              {dashboard.profiles.map((item) => <div className="admin-row" key={item.id}><div><strong>{item.name}</strong><small>{item.email}</small></div><select aria-label={`${item.name} 회원 권한`} value={item.role} onChange={(e) => updateProfile(item, { role: e.target.value as Profile["role"] })}><option value="member">회원</option><option value="admin">관리자</option></select><select aria-label={`${item.name} 회원 상태`} value={item.status} onChange={(e) => updateProfile(item, { status: e.target.value as Profile["status"] })}><option value="active">정상</option><option value="blocked">정지</option></select></div>)}
            </div>}

            {tab === "rooms" && <div className="admin-editor">
              {dashboard.rooms.map((room, index) => <div className="editor-grid room-editor" key={room.id}><label>객실 코드<input value={room.id} onChange={(e) => setDashboard({ ...dashboard, rooms: dashboard.rooms.map((r, i) => i === index ? { ...r, id: e.target.value } : r) })} /></label><label>객실명<input value={room.name} onChange={(e) => setDashboard({ ...dashboard, rooms: dashboard.rooms.map((r, i) => i === index ? { ...r, name: e.target.value } : r) })} /></label><label>기본 요금<input type="number" value={room.price} onChange={(e) => setDashboard({ ...dashboard, rooms: dashboard.rooms.map((r, i) => i === index ? { ...r, price: Number(e.target.value) } : r) })} /></label><label>최대 인원<input type="number" value={room.capacity} onChange={(e) => setDashboard({ ...dashboard, rooms: dashboard.rooms.map((r, i) => i === index ? { ...r, capacity: Number(e.target.value) } : r) })} /></label><label className="check"><input type="checkbox" checked={room.active} onChange={(e) => setDashboard({ ...dashboard, rooms: dashboard.rooms.map((r, i) => i === index ? { ...r, active: e.target.checked } : r) })} /> 판매 중</label></div>)}
              <button className="portal-primary" onClick={() => saveDashboard("rooms")} disabled={busy}>객실 정보 저장</button>
            </div>}

            {tab === "rules" && <div className="admin-editor">
              {dashboard.rules.map((rule, index) => <div className="rule-card" key={rule.id}><div className="editor-grid"><label>조건명<input value={rule.label} onChange={(e) => setDashboard({ ...dashboard, rules: dashboard.rules.map((r, i) => i === index ? { ...r, label: e.target.value } : r) })} /></label><label>객실<select value={rule.roomId} onChange={(e) => setDashboard({ ...dashboard, rules: dashboard.rules.map((r, i) => i === index ? { ...r, roomId: e.target.value } : r) })}><option value="">전체 객실</option>{dashboard.rooms.map((room) => <option key={room.id}>{room.id}</option>)}</select></label><label>유형<select value={rule.type} onChange={(e) => setDashboard({ ...dashboard, rules: dashboard.rules.map((r, i) => i === index ? { ...r, type: e.target.value as Rule["type"] } : r) })}><option value="price">요금 조정</option><option value="closed">판매 중지</option></select></label><label>시작일<input type="date" value={rule.startDate} onChange={(e) => setDashboard({ ...dashboard, rules: dashboard.rules.map((r, i) => i === index ? { ...r, startDate: e.target.value } : r) })} /></label><label>종료일<input type="date" value={rule.endDate} onChange={(e) => setDashboard({ ...dashboard, rules: dashboard.rules.map((r, i) => i === index ? { ...r, endDate: e.target.value } : r) })} /></label><label>1박 조정액<input type="number" value={rule.adjustment} onChange={(e) => setDashboard({ ...dashboard, rules: dashboard.rules.map((r, i) => i === index ? { ...r, adjustment: Number(e.target.value) } : r) })} /></label><label>최소 숙박<input type="number" min="1" value={rule.minNights} onChange={(e) => setDashboard({ ...dashboard, rules: dashboard.rules.map((r, i) => i === index ? { ...r, minNights: Number(e.target.value) } : r) })} /></label></div><button className="text-danger" onClick={() => setDashboard({ ...dashboard, rules: dashboard.rules.filter((_, i) => i !== index) })}>조건 삭제</button></div>)}
              <div className="editor-actions"><button onClick={() => setDashboard({ ...dashboard, rules: [...dashboard.rules, { id: crypto.randomUUID(), roomId: "", type: "price", startDate: "", endDate: "", adjustment: 0, minNights: 1, active: true, label: "새 조건" }] })}>+ 조건 추가</button><button className="portal-primary" onClick={() => saveDashboard("rules")} disabled={busy}>일정 조건 저장</button></div>
            </div>}

            {tab === "content" && <div className="admin-editor content-editor">
              <p>배포 가능한 HTTPS 이미지 URL을 입력하세요. 비워두면 기본 이미지가 사용됩니다.</p>
              {[["heroImage", "메인 히어로"], ["suiteImage", "ABOUT 객실"], ["locationImage", "LOCATION"]].map(([key, label]) => <label key={key}>{label}<input type="url" placeholder="https://..." value={dashboard.content[key] || ""} onChange={(e) => setDashboard({ ...dashboard, content: { ...dashboard.content, [key]: e.target.value } })} /></label>)}
              <button className="portal-primary" onClick={() => saveDashboard("content")} disabled={busy}>이미지 설정 저장</button>
            </div>}
            <div className="admin-foot"><button onClick={() => setView("account")}>마이페이지</button><button onClick={() => { signOut(); setProfile(null); close(); }}>로그아웃</button></div>
          </div>
        )}
        {message && <p className="portal-message" role="status">{message}</p>}
      </div>
    </div>
  );
}
