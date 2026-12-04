"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";

type Student = { _id: string; name: string; registration: string; email: string; phone: string; faculty: string; batch: string; createdAt: string };
type Category = { _id: string; name: string; code: string; description: string; createdAt: string };
type Certificate = { _id: string; number: string; studentId: string; categoryId: string; issueDate: string; issuedBy: string; status: "Issued" | "Pending" | "Revoked"; remarks: string; file?: { name: string; type: string }; createdAt: string };
type Data = { students: Student[]; categories: Category[]; certificates: Certificate[] };
type Section = "Dashboard" | "Students" | "Certificates" | "Certificate Search" | "Categories";

const emptyData: Data = { students: [], categories: [], certificates: [] };
const nav: { label: Section; icon: string }[] = [
  { label: "Dashboard", icon: "grid" }, { label: "Students", icon: "users" },
  { label: "Certificates", icon: "file" }, { label: "Certificate Search", icon: "search" }, { label: "Categories", icon: "layers" },
];

function Icon({ name, size = 18 }: { name: string; size?: number }) {
  const paths: Record<string, React.ReactNode> = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
    users: <><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></>,
    file: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8"/></>,
    search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
    layers: <><path d="m12 2 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 17l9 5 9-5"/></>,
    plus: <><path d="M12 5v14M5 12h14"/></>,
    arrow: <><path d="M7 17 17 7M7 7h10v10"/></>,
    clock: <><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></>,
    check: <path d="m5 12 4 4L19 6"/>,
    close: <><path d="m18 6-12 12M6 6l12 12"/></>,
    logout: <><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/></>,
    download: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] ?? paths.file}</svg>;
}

function dateLabel(value: string) { return value ? new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—"; }

export default function Home() {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [data, setData] = useState<Data>(emptyData);
  const [currentUser, setCurrentUser] = useState<{ username: string; role: "admin" | "staff" } | null>(null);
  const [section, setSection] = useState<Section>("Dashboard");
  const [query, setQuery] = useState("");
  const [modal, setModal] = useState<"student" | "certificate" | "category" | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [loginError, setLoginError] = useState("");

  const refresh = useCallback(async () => {
    const response = await fetch("/api/records", { cache: "no-store" });
    if (response.status === 401) { setAuthenticated(false); return; }
    if (!response.ok) throw new Error("Could not load records. Check your database connection.");
    const records = await response.json();
    setData(records);
    setCurrentUser(records.user ?? null);
    setAuthenticated(true);
  }, []);

  useEffect(() => {
    let mounted = true;
    fetch("/api/records", { cache: "no-store" }).then(async (response) => {
      if (!mounted) return;
      if (response.status === 401) { setAuthenticated(false); return; }
      if (!response.ok) throw new Error("Could not load records. Check your database connection.");
      const records = await response.json();
      if (mounted) { setData(records); setCurrentUser(records.user ?? null); setAuthenticated(true); }
    }).catch((reason: Error) => { if (mounted) { setError(reason.message); setAuthenticated(true); } });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const studentById = useMemo(() => new Map(data.students.map((student) => [student._id, student])), [data.students]);
  const categoryById = useMemo(() => new Map(data.categories.map((category) => [category._id, category])), [data.categories]);
  const filteredCertificates = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return data.certificates;
    return data.certificates.filter((certificate) => {
      const student = studentById.get(certificate.studentId);
      const category = categoryById.get(certificate.categoryId);
      return [certificate.number, certificate.status, certificate.issuedBy, student?.name, student?.registration, category?.name].some((value) => value?.toLowerCase().includes(needle));
    });
  }, [categoryById, data.certificates, query, studentById]);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setLoginError("");
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: form.get("username"), password: form.get("password") }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Sign in failed.");
      await refresh();
    } catch (reason) { setLoginError(reason instanceof Error ? reason.message : "Could not sign in."); }
    finally { setBusy(false); }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setAuthenticated(false); setData(emptyData); setCurrentUser(null); setSection("Dashboard");
  }

  async function submitRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!modal) return;
    setBusy(true); setError("");
    const form = new FormData(event.currentTarget);
    const collection = modal === "student" ? "students" : modal === "category" ? "categories" : "certificates";
    try {
      const values: Record<string, unknown> = Object.fromEntries(form.entries());
      const selectedFile = values.file;
      if (selectedFile instanceof File) {
        if (selectedFile.size > 5 * 1024 * 1024) throw new Error("Choose a file smaller than 5 MB.");
        if (selectedFile.size) {
          const bytes = new Uint8Array(await selectedFile.arrayBuffer());
          let binary = "";
          for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
          values.file = { name: selectedFile.name, type: selectedFile.type, data: btoa(binary) };
        } else delete values.file;
      }
      const response = await fetch("/api/records", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ collection, record: values }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not save this record.");
      await refresh(); setNotice("Record saved successfully."); setModal(null);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not save this record."); }
    finally { setBusy(false); }
  }

  async function deleteRecord(collection: string, id: string, label: string) {
    if (!window.confirm(`Delete ${label}? This cannot be undone.`)) return;
    const response = await fetch(`/api/records?id=${encodeURIComponent(id)}&collection=${collection}`, { method: "DELETE" });
    const result = await response.json();
    if (!response.ok) { setError(result.error || "Could not delete record."); return; }
    await refresh(); setNotice("Record deleted.");
  }

  async function downloadCertificate(certificate: Certificate) {
    const response = await fetch(`/api/records/file?id=${encodeURIComponent(certificate._id)}`);
    if (!response.ok) { setError("No scanned copy is attached to this certificate."); return; }
    const blob = await response.blob(); const url = URL.createObjectURL(blob); const anchor = document.createElement("a");
    anchor.href = url; anchor.download = certificate.file?.name || certificate.number; anchor.click(); URL.revokeObjectURL(url);
  }

  if (authenticated === null) return <main className="loading-screen"><div className="loader"/><span>Connecting to certificate records…</span></main>;
  if (!authenticated) return <main className="login-page"><div className="login-art"><div className="art-orb orb-one"/><div className="art-orb orb-two"/><div className="art-mark"><span>CD</span></div><div className="art-copy"><p>ACADEMIC RECORDS OFFICE</p><h1>Every record,<br/>right where it belongs.</h1><span>A calmer way to issue, find and verify student certificates.</span></div><div className="art-footer">Credential Desk <span>•</span> Secure records workspace</div></div><section className="login-panel"><div className="login-form-wrap"><div className="mobile-brand"><span className="brand-badge">CD</span><b>Credential Desk</b></div><p className="eyebrow">ADMINISTRATOR PORTAL</p><h2>Welcome back</h2><p className="muted login-subtitle">Sign in to manage certificates and student records.</p><form onSubmit={login} className="stack-form"><label>Username<input name="username" autoComplete="username" placeholder="Your administrator username" required/></label><label>Password<input name="password" type="password" autoComplete="current-password" placeholder="Enter your password" required/></label>{loginError && <div className="form-error">{loginError}</div>}<button className="primary-button full-button" disabled={busy}>{busy ? "Signing in…" : "Sign in to dashboard"}<span>→</span></button></form><div className="login-note"><span className="secure-dot"/> Your session is encrypted and secure</div></div></section></main>;

  const activeTitle = section === "Certificate Search" ? "Certificate search" : section === "Certificates" ? "Certificate management" : section === "Students" ? "Student information" : section === "Categories" ? "Certificate categories" : "Dashboard";
  return <div className="app-shell">
    <aside className="sidebar"><div className="brand"><span className="brand-badge">CD</span><span><b>Credential Desk</b><small>Certificate management</small></span></div><div className="side-label">WORKSPACE</div><nav>{nav.map((item) => <button key={item.label} className={`nav-item ${section === item.label ? "active" : ""}`} onClick={() => { setSection(item.label); setQuery(""); }}><Icon name={item.icon}/><span>{item.label}</span>{item.label === "Certificates" && data.certificates.length > 0 && <small className="nav-count">{data.certificates.length}</small>}</button>)}</nav><div className="sidebar-bottom"><div className="admin-card"><span className="avatar">{currentUser?.username.slice(0, 1).toUpperCase() || "A"}</span><div><b>{currentUser?.username || "Administrator"}</b><small>{currentUser?.role === "admin" ? "System administrator" : "Records staff"}</small></div><span className="online-dot"/></div><button className="signout" onClick={logout}><Icon name="logout" size={16}/> Sign out</button><div className="side-version">CREDENTIAL DESK · RECORDS</div></div></aside>
    <main className="main-area"><header className="topbar"><div className="breadcrumb"><span>Workspace</span><b>/</b><strong>{section}</strong></div><div className="topbar-right"><span className="office-indicator"><span className="online-dot"/> Academic Records Office</span><span className="top-avatar">A</span></div></header><div className="content">
      <div className="page-heading"><div><p className="eyebrow">RECORDS CONSOLE <span>·</span> {new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "Asia/Kathmandu" })}</p><h1>{activeTitle}</h1><p className="muted">{section === "Dashboard" ? "A clear view of your student records and issued certificates." : section === "Students" ? "Manage student details and their academic records." : section === "Categories" ? "Keep certificate types consistent across your institution." : section === "Certificate Search" ? "Find and verify a certificate by number, student or type." : "Create, track and manage official certificate records."}</p></div>{section !== "Certificate Search" && (section !== "Categories" || currentUser?.role === "admin") && <button className="primary-button heading-action" onClick={() => setModal(section === "Students" ? "student" : section === "Categories" ? "category" : "certificate")}><Icon name="plus" size={17}/>{section === "Students" ? "Add student" : section === "Categories" ? "Add category" : "Issue certificate"}</button>}</div>
      {error && <div className="alert-error"><span>{error}</span><button onClick={() => setError("")} aria-label="Dismiss"><Icon name="close" size={16}/></button></div>}
      {section === "Dashboard" && <Dashboard data={data} canManage={currentUser?.role === "admin"} studentById={studentById} categoryById={categoryById} onNavigate={setSection} onDelete={deleteRecord} onOpenFile={downloadCertificate}/>}
      {section === "Students" && <Students data={data} canManage={currentUser?.role === "admin"} query={query} setQuery={setQuery} onDelete={(id, name) => deleteRecord("students", id, name)} onAdd={() => setModal("student")}/>}
      {section === "Categories" && <Categories data={data} canManage={currentUser?.role === "admin"} query={query} setQuery={setQuery} onDelete={(id, name) => deleteRecord("categories", id, name)} onAdd={() => setModal("category")}/>}
      {section === "Certificates" && <Certificates canManage={currentUser?.role === "admin"} studentById={studentById} categoryById={categoryById} filtered={filteredCertificates} query={query} setQuery={setQuery} onAdd={() => setModal("certificate")} onDelete={(id, number) => deleteRecord("certificates", id, number)} onOpenFile={downloadCertificate}/>}
      {section === "Certificate Search" && <Certificates canManage={currentUser?.role === "admin"} studentById={studentById} categoryById={categoryById} filtered={filteredCertificates} query={query} setQuery={setQuery} onAdd={() => setModal("certificate")} onDelete={(id, number) => deleteRecord("certificates", id, number)} onOpenFile={downloadCertificate} searchPage/>}
    </div></main>
    {modal && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div className="modal-head"><div><p className="eyebrow">NEW RECORD</p><h2 id="modal-title">{modal === "student" ? "Add a student" : modal === "category" ? "Add a category" : "Issue a certificate"}</h2></div><button className="icon-button" onClick={() => setModal(null)} aria-label="Close"><Icon name="close"/></button></div><form className="record-form" onSubmit={submitRecord}>
      {modal === "student" && <><label>Full name<input name="name" placeholder="e.g. Aarav Sharma" required maxLength={100}/></label><label>Registration number<input name="registration" placeholder="TU-2081-001" required maxLength={40}/></label><div className="form-grid"><label>Email address<input type="email" name="email" placeholder="student@college.edu.np"/></label><label>Phone<input name="phone" placeholder="+977 98XXXXXXXX"/></label><label>Faculty / program<input name="faculty" placeholder="BSc CSIT" required maxLength={80}/></label><label>Batch<input name="batch" placeholder="2081" required maxLength={20}/></label></div></>}
      {modal === "category" && <><label>Category name<input name="name" placeholder="Academic Transcript" required maxLength={80}/></label><label>Short code<input name="code" placeholder="TRN" required maxLength={12}/></label><label>Description<textarea name="description" placeholder="Describe when this category is used" rows={3} maxLength={300}/></label></>}
      {modal === "certificate" && <><div className="form-grid"><label>Certificate number<input name="number" placeholder="CN-2081-001" required maxLength={50}/></label><label>Issue date<input name="issueDate" type="date" required defaultValue={new Date().toISOString().slice(0, 10)}/></label><label>Student<select name="studentId" required defaultValue=""><option value="" disabled>Select student</option>{data.students.map((student) => <option key={student._id} value={student._id}>{student.name} · {student.registration}</option>)}</select></label><label>Certificate type<select name="categoryId" required defaultValue=""><option value="" disabled>Select category</option>{data.categories.map((category) => <option key={category._id} value={category._id}>{category.name}</option>)}</select></label><label>Issued by<input name="issuedBy" placeholder="Office of the Registrar" required maxLength={100}/></label><label>Status<select name="status" defaultValue="Issued"><option>Issued</option><option>Pending</option><option>Revoked</option></select></label></div><label>Scanned copy <span className="optional-label">PDF or image · up to 5 MB</span><input name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="file-input"/></label><label>Remarks <span className="optional-label">Optional</span><textarea name="remarks" rows={2} placeholder="Additional notes" maxLength={500}/></label>{data.students.length === 0 && <div className="form-hint">Add at least one student before issuing a certificate.</div>}</>}
      {error && <div className="form-error">{error}</div>}<div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setModal(null)}>Cancel</button><button className="primary-button" disabled={busy || (modal === "certificate" && (data.students.length === 0 || data.categories.length === 0))}>{busy ? "Saving…" : modal === "certificate" ? "Issue certificate" : modal === "student" ? "Add student" : "Add category"}</button></div></form></section></div>}
    {notice && <div className="toast"><span><Icon name="check" size={16}/></span>{notice}</div>}
  </div>;
}

function Metric({ label, value, note, icon, tone }: { label: string; value: number; note: string; icon: string; tone: string }) {
  return <div className="metric-card"><div className="metric-top"><span>{label}</span><span className={`metric-icon ${tone}`}><Icon name={icon} size={19}/></span></div><strong>{value.toLocaleString()}</strong><small>{note}</small></div>;
}

function Dashboard({ data, canManage, studentById, categoryById, onNavigate, onDelete, onOpenFile }: { data: Data; canManage: boolean; studentById: Map<string, Student>; categoryById: Map<string, Category>; onNavigate: (section: Section) => void; onDelete: (collection: string, id: string, label: string) => void; onOpenFile: (certificate: Certificate) => void }) {
  const pending = data.certificates.filter((certificate) => certificate.status === "Pending").length;
  const recent = [...data.certificates].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6);
  return <><section className="metrics-grid"><Metric label="Total certificates" value={data.certificates.length} note="All records in your registry" icon="file" tone="mint"/><Metric label="Registered students" value={data.students.length} note="Student profiles maintained" icon="users" tone="blue"/><Metric label="Certificate categories" value={data.categories.length} note="Active document types" icon="layers" tone="violet"/><Metric label="Pending review" value={pending} note={pending ? "Awaiting final review" : "Everything is up to date"} icon="clock" tone="amber"/></section><div className="dashboard-grid"><section className="panel recent-panel"><div className="panel-heading"><div><h2>Recent certificates</h2><p>Latest activity in your certificate registry</p></div><button className="text-button" onClick={() => onNavigate("Certificates")}>View all <Icon name="arrow" size={14}/></button></div>{recent.length ? <CertificateTable certificates={recent} studentById={studentById} categoryById={categoryById} canManage={canManage} onDelete={onDelete} onOpenFile={onOpenFile}/> : <EmptyState title="No certificates yet" detail="Issue a certificate to see it in your registry." action="Issue certificate" onAction={() => onNavigate("Certificates")}/>}</section><aside className="dashboard-aside"><section className="panel quick-panel"><div className="panel-heading"><div><h2>Quick actions</h2><p>Common records tasks</p></div></div><button className="quick-action" onClick={() => onNavigate("Students")}><span className="quick-icon blue"><Icon name="users"/></span><span><b>Register student</b><small>Add a new student profile</small></span><Icon name="arrow" size={16}/></button><button className="quick-action" onClick={() => onNavigate("Certificates")}><span className="quick-icon mint"><Icon name="file"/></span><span><b>Issue certificate</b><small>Create an official record</small></span><Icon name="arrow" size={16}/></button><button className="quick-action" onClick={() => onNavigate("Certificate Search")}><span className="quick-icon violet"><Icon name="search"/></span><span><b>Find a certificate</b><small>Search and verify a record</small></span><Icon name="arrow" size={16}/></button></section><section className="registry-note"><span className="note-icon">✦</span><div><b>Records kept in sync</b><p>Every update is saved to your secure database.</p></div></section></aside></div></>;
}

function SearchBox({ query, setQuery, placeholder = "Search by name, ID or number…" }: { query: string; setQuery: (value: string) => void; placeholder?: string }) { return <label className="search-box"><Icon name="search" size={17}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={placeholder}/>{query && <button type="button" aria-label="Clear search" onClick={() => setQuery("")}><Icon name="close" size={14}/></button>}</label>; }

function Students({ data, canManage, query, setQuery, onDelete, onAdd }: { data: Data; canManage: boolean; query: string; setQuery: (value: string) => void; onDelete: (id: string, name: string) => void; onAdd: () => void }) {
  const filtered = data.students.filter((student) => [student.name, student.registration, student.email, student.faculty, student.batch].some((value) => value?.toLowerCase().includes(query.toLowerCase())));
  return <section className="panel table-panel"><div className="table-toolbar"><div><h2>Student directory <span className="count-pill">{filtered.length}</span></h2><p>Student profiles linked to certificate records</p></div><SearchBox query={query} setQuery={setQuery} placeholder="Search students…"/></div><div className="table-wrap"><table><thead><tr><th>STUDENT</th><th>REGISTRATION</th><th>FACULTY</th><th>BATCH</th><th>CONTACT</th>{canManage && <th/>}</tr></thead><tbody>{filtered.map((student) => <tr key={student._id}><td><div className="person-cell"><span className="person-avatar">{student.name.slice(0, 1).toUpperCase()}</span><span><b>{student.name}</b><small>{student.email || "Email not provided"}</small></span></div></td><td><span className="code-text">{student.registration}</span></td><td>{student.faculty}</td><td>{student.batch}</td><td>{student.phone || <span className="muted">—</span>}</td>{canManage && <td><button className="row-delete" onClick={() => onDelete(student._id, student.name)}>Delete</button></td>}</tr>)}</tbody></table>{filtered.length === 0 && <EmptyState title={query ? "No students match your search" : "No students yet"} detail={query ? "Try a name, registration number or faculty." : "Register your first student to start issuing certificates."} action={!query ? "Add student" : undefined} onAction={onAdd}/>}</div></section>;
}

function Categories({ data, canManage, query, setQuery, onDelete, onAdd }: { data: Data; canManage: boolean; query: string; setQuery: (value: string) => void; onDelete: (id: string, name: string) => void; onAdd: () => void }) {
  const filtered = data.categories.filter((category) => [category.name, category.code, category.description].some((value) => value?.toLowerCase().includes(query.toLowerCase())));
  return <><div className="category-toolbar"><div><h2>All categories <span className="count-pill">{filtered.length}</span></h2><p>Use consistent types so every record is easy to find.</p></div><SearchBox query={query} setQuery={setQuery} placeholder="Search categories…"/></div><div className="category-grid">{filtered.map((category, index) => <article className="category-card" key={category._id}><div className="category-card-top"><span className={`category-code color-${index % 4}`}>{category.code}</span>{canManage && <button className="row-delete" onClick={() => onDelete(category._id, category.name)}>Delete</button>}</div><h3>{category.name}</h3><p>{category.description || "No description added yet."}</p><div className="category-card-foot"><span>{data.certificates.filter((certificate) => certificate.categoryId === category._id).length} certificates</span><span className="category-dot"/></div></article>)}</div>{filtered.length === 0 && <div className="panel"><EmptyState title={query ? "No categories match your search" : "No categories yet"} detail={query ? "Try another search." : "Add a category to organize your certificates."} action={!query && canManage ? "Add category" : undefined} onAction={onAdd}/></div>}</>;
}

function Certificates({ canManage, studentById, categoryById, filtered, query, setQuery, onAdd, onDelete, onOpenFile, searchPage = false }: { canManage: boolean; studentById: Map<string, Student>; categoryById: Map<string, Category>; filtered: Certificate[]; query: string; setQuery: (value: string) => void; onAdd: () => void; onDelete: (id: string, number: string) => void; onOpenFile: (certificate: Certificate) => void; searchPage?: boolean }) {
  const [status, setStatus] = useState("All statuses");
  const results = status === "All statuses" ? filtered : filtered.filter((certificate) => certificate.status === status);
  return <section className="panel table-panel"><div className="table-toolbar"><div><h2>{searchPage ? "Search certificate records" : "Certificate registry"} <span className="count-pill">{results.length}</span></h2><p>{searchPage ? "Results update as you type across certificate, student and type." : "Official certificates linked to registered students."}</p></div><div className="toolbar-controls"><SearchBox query={query} setQuery={setQuery} placeholder="Number, student or type…"/><select aria-label="Filter by status" value={status} onChange={(event) => setStatus(event.target.value)}><option>All statuses</option><option>Issued</option><option>Pending</option><option>Revoked</option></select></div></div><div className="table-wrap"><CertificateTable certificates={results} studentById={studentById} categoryById={categoryById} canManage={canManage} onDelete={(collection, id, label) => onDelete(id, label)} onOpenFile={onOpenFile}/>{results.length === 0 && <EmptyState title={query || status !== "All statuses" ? "No matching certificates" : "No certificates yet"} detail={query || status !== "All statuses" ? "Change the search or status filter and try again." : "Issue a certificate to see it in your registry."} action={!searchPage && !query && status === "All statuses" ? "Issue certificate" : undefined} onAction={onAdd}/>}</div></section>;
}

function CertificateTable({ certificates, studentById, categoryById, canManage, onDelete, onOpenFile }: { certificates: Certificate[]; studentById: Map<string, Student>; categoryById: Map<string, Category>; canManage: boolean; onDelete: (collection: string, id: string, label: string) => void; onOpenFile: (certificate: Certificate) => void }) {
  return <div className="table-wrap"><table><thead><tr><th>CERTIFICATE</th><th>STUDENT</th><th>CATEGORY</th><th>ISSUE DATE</th><th>STATUS</th><th>ACTIONS</th></tr></thead><tbody>{certificates.map((certificate) => { const student = studentById.get(certificate.studentId); const category = categoryById.get(certificate.categoryId); return <tr key={certificate._id}><td><span className="certificate-number">{certificate.number}</span>{certificate.file && <small className="attachment-label">📎 {certificate.file.name}</small>}</td><td><div className="table-primary">{student?.name || "Unknown student"}</div><small className="table-secondary">{student?.registration || "Student record unavailable"}</small></td><td>{category?.name || "Unknown category"}</td><td>{dateLabel(certificate.issueDate)}</td><td><span className={`status status-${certificate.status.toLowerCase()}`}><span/>{certificate.status}</span></td><td><div className="row-actions">{certificate.file && <button className="icon-button small-icon" title="Download scanned copy" onClick={() => onOpenFile(certificate)}><Icon name="download" size={15}/></button>}{canManage && <button className="row-delete" onClick={() => onDelete("certificates", certificate._id, certificate.number)}>Delete</button>}</div></td></tr>; })}</tbody></table></div>;
}

function EmptyState({ title, detail, action, onAction }: { title: string; detail: string; action?: string; onAction: () => void }) { return <div className="empty-state"><span className="empty-icon"><Icon name="file" size={20}/></span><b>{title}</b><p>{detail}</p>{action && <button className="secondary-button" onClick={onAction}><Icon name="plus" size={15}/>{action}</button>}</div>; }
