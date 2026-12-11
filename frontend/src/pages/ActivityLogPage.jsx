import { useEffect, useMemo, useState } from "react";
import { useOutletContext } from "react-router-dom";
import axiosClient from "../api/axiosClient";

const TYPE_LABELS = {
  login: "Giriş",
  logout: "Çıkış",
  page_view: "Sayfa",
  click: "Tıklama",
  action: "İşlem",
};

function formatDateTime(value) {
  if (!value) return "-";
  try {
    return new Date(value).toLocaleString("tr-TR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return value;
  }
}

function minutesLabel(min) {
  if (!min) return "0 dk";
  if (min < 60) return `${min} dk`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${h} sa ${m} dk`;
}

export default function ActivityLogPage() {
  const { user } = useOutletContext();
  const isAdmin = user?.role === "admin";

  const [summary, setSummary] = useState([]);
  const [logs, setLogs] = useState([]);
  const [pageInfo, setPageInfo] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState(null);

  const [filters, setFilters] = useState({ user: "", type: "", from: "", to: "" });
  const [page, setPage] = useState(1);

  const userOptions = useMemo(
    () => summary.map((s) => ({ email: s.userEmail, name: s.userName })),
    [summary]
  );

  async function loadSummary() {
    try {
      const res = await axiosClient.get("/activity/summary");
      setSummary(res.data.data || []);
    } catch (err) {
      if (err.response?.status === 403) setError("Bu sayfa yalnız admin içindir.");
      else setError("Özet alınamadı.");
    }
  }

  async function loadLogs() {
    setLoading(true);
    try {
      const params = { page, limit: 100 };
      if (filters.user) params.user = filters.user;
      if (filters.type) params.type = filters.type;
      if (filters.from) params.from = filters.from;
      if (filters.to) params.to = filters.to;

      const res = await axiosClient.get("/activity/logs", { params });
      setLogs(res.data.data || []);
      setPageInfo({
        page: res.data.page,
        totalPages: res.data.totalPages,
        total: res.data.total,
      });
      setError(null);
    } catch (err) {
      if (err.response?.status === 403) setError("Bu sayfa yalnız admin içindir.");
      else setError("Loglar alınamadı.");
    } finally {
      setLoading(false);
    }
  }

  async function clearAllLogs() {
    const ok = window.confirm(
      "Tüm loglar ve süre kayıtları kalıcı olarak silinecek. Bu işlem geri alınamaz. Emin misin?"
    );
    if (!ok) return;

    setClearing(true);
    try {
      await axiosClient.delete("/activity");
      setPage(1);
      setSummary([]);
      setLogs([]);
      await loadSummary();
      await loadLogs();
      setError(null);
    } catch (err) {
      if (err.response?.status === 403) setError("Bu işlem yalnız admin içindir.");
      else setError("Loglar silinemedi.");
    } finally {
      setClearing(false);
    }
  }

  useEffect(() => {
    if (isAdmin) loadSummary();
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin) loadLogs();
  }, [isAdmin, page, filters]);

  if (!isAdmin) {
    return (
      <div className="rounded-3xl border border-rose-100 bg-white p-8 text-center text-rose-600">
        Bu sayfa yalnız admin içindir.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-green-950">Kullanıcı Logları</h1>
        <p className="text-sm text-green-700">
          Kim ne zaman giriş yaptı, nerelere tıkladı, ne kadar süre geçirdi.
        </p>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-100 bg-rose-50 p-4 text-sm text-rose-600">
          {error}
        </div>
      )}

      {/* Kullanıcı özetleri */}
      <div className="grid gap-4 sm:grid-cols-2">
        {summary.map((s) => (
          <div
            key={s.userEmail}
            className="rounded-3xl border border-green-100 bg-white p-5 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="font-semibold text-green-950">{s.userName || s.userEmail}</p>
                <p className="text-xs text-green-600">{s.userEmail}</p>
              </div>
              <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-medium text-green-800">
                {minutesLabel(s.totalActiveMinutes)}
              </span>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs text-green-700">
              <Stat label="Oturum" value={s.sessions || 0} />
              <Stat label="Sayfa" value={s.pageViews || s.counts?.page_view || 0} />
              <Stat label="Tıklama" value={s.counts?.click || 0} />
              <Stat label="Giriş" value={s.counts?.login || 0} />
              <Stat label="İşlem" value={s.counts?.action || 0} />
              <Stat label="Son" value={null} sub={formatDateTime(s.lastActivityAt)} />
            </div>
          </div>
        ))}
      </div>

      {/* Filtreler */}
      <div className="flex flex-wrap items-end gap-3 rounded-3xl border border-green-100 bg-white p-4">
        <Field label="Kullanıcı">
          <select
            className="rounded-xl border border-green-200 px-3 py-2 text-sm"
            value={filters.user}
            onChange={(e) => {
              setPage(1);
              setFilters((f) => ({ ...f, user: e.target.value }));
            }}
          >
            <option value="">Hepsi</option>
            {userOptions.map((u) => (
              <option key={u.email} value={u.email}>
                {u.name || u.email}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Tür">
          <select
            className="rounded-xl border border-green-200 px-3 py-2 text-sm"
            value={filters.type}
            onChange={(e) => {
              setPage(1);
              setFilters((f) => ({ ...f, type: e.target.value }));
            }}
          >
            <option value="">Hepsi</option>
            {Object.entries(TYPE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Başlangıç">
          <input
            type="date"
            className="rounded-xl border border-green-200 px-3 py-2 text-sm"
            value={filters.from}
            onChange={(e) => {
              setPage(1);
              setFilters((f) => ({ ...f, from: e.target.value }));
            }}
          />
        </Field>

        <Field label="Bitiş">
          <input
            type="date"
            className="rounded-xl border border-green-200 px-3 py-2 text-sm"
            value={filters.to}
            onChange={(e) => {
              setPage(1);
              setFilters((f) => ({ ...f, to: e.target.value }));
            }}
          />
        </Field>

        <button
          className="rounded-xl border border-green-200 px-4 py-2 text-sm text-green-800 hover:bg-green-50"
          onClick={() => {
            setPage(1);
            setFilters({ user: "", type: "", from: "", to: "" });
          }}
        >
          Filtreleri Temizle
        </button>

        <button
          onClick={clearAllLogs}
          disabled={clearing}
          className="ml-auto rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
        >
          {clearing ? "Siliniyor..." : "Tüm Logları Sil"}
        </button>
      </div>

      {/* Log tablosu */}
      <div className="overflow-x-auto rounded-3xl border border-green-100 bg-white">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-green-50 text-xs uppercase text-green-700">
            <tr>
              <th className="px-4 py-3">Zaman</th>
              <th className="px-4 py-3">Kullanıcı</th>
              <th className="px-4 py-3">Tür</th>
              <th className="px-4 py-3">Sayfa / İşlem</th>
              <th className="px-4 py-3">Ayrıntı</th>
              <th className="px-4 py-3">IP</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-green-50">
            {loading && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-green-600">
                  Yükleniyor...
                </td>
              </tr>
            )}
            {!loading && logs.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-green-600">
                  Kayıt yok.
                </td>
              </tr>
            )}
            {!loading &&
              logs.map((log) => (
                <tr key={log._id} className="hover:bg-green-50/40">
                  <td className="whitespace-nowrap px-4 py-2 text-green-900">
                    {formatDateTime(log.createdAt)}
                  </td>
                  <td className="px-4 py-2">
                    <span className="font-medium text-green-950">{log.userName}</span>
                  </td>
                  <td className="px-4 py-2">
                    <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs text-green-800">
                      {TYPE_LABELS[log.type] || log.type}
                    </span>
                  </td>
                  <td className="px-4 py-2 text-green-900">
                    {log.action || log.path || "-"}
                  </td>
                  <td className="max-w-xs truncate px-4 py-2 text-green-700" title={log.label}>
                    {log.label || (log.details?.href ? log.details.href : "-")}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2 text-xs text-green-500">
                    {log.ip || "-"}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>

      {/* Sayfalama */}
      <div className="flex items-center justify-between text-sm text-green-700">
        <span>
          {pageInfo.total} kayıt • Sayfa {pageInfo.page} / {pageInfo.totalPages || 1}
        </span>
        <div className="flex gap-2">
          <button
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded-xl border border-green-200 px-3 py-1.5 disabled:opacity-40"
          >
            Önceki
          </button>
          <button
            disabled={page >= (pageInfo.totalPages || 1)}
            onClick={() => setPage((p) => p + 1)}
            className="rounded-xl border border-green-200 px-3 py-1.5 disabled:opacity-40"
          >
            Sonraki
          </button>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, sub }) {
  return (
    <div className="rounded-xl bg-green-50/60 px-2 py-2">
      {value != null && <p className="text-base font-semibold text-green-900">{value}</p>}
      {sub && <p className="text-[10px] leading-tight text-green-600">{sub}</p>}
      <p className="text-[10px] uppercase tracking-wide text-green-500">{label}</p>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <label className="flex flex-col gap-1 text-xs text-green-700">
      <span>{label}</span>
      {children}
    </label>
  );
}
