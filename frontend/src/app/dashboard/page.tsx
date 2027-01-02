"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowUpRight,
  BarChart3,
  Bot,
  ClipboardList,
  CloudRain,
  LocateFixed,
  MapPin,
  Sprout,
  Store,
  TrendingUp,
  Truck,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { Badge, Button, Card, Skeleton } from "@/components/ui/primitives";
import { apiRequest } from "@/lib/api";
import { getGeolocationErrorMessage, getGeolocationSupportError } from "@/lib/geolocation";
import { useAuthStore } from "@/stores/auth-store";
import {
  DATA_TYPE_LABELS,
  formatDateID,
  formatRupiah,
  PO_STATUS_STYLES,
  PROJECT_STATUS_STYLES,
} from "@/lib/utils";

export default function DashboardPage() {
  const user = useAuthStore((s) => s.user);
  const { data, isLoading, error } = useQuery<any>({
    queryKey: ["dashboard-summary"],
    queryFn: () => apiRequest("/dashboard/summary"),
    enabled: !!user,
  });

  return (
    <AppShell
      title={`Selamat datang kembali, ${user?.full_name || "Pengguna"}`}
      subtitle="Berikut perkembangan kegiatan bisnis pertanian Anda hari ini."
    >
      {isLoading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {[...Array(6)].map((_, i) => (
              <Skeleton key={i} className="h-28" />
            ))}
          </div>
          <Skeleton className="h-72" />
        </div>
      ) : error ? (
        <Card className="p-6 text-rose-700 bg-rose-50 border-rose-200 text-sm">
          Gagal memuat data dashboard. Pastikan backend API berjalan dan coba muat ulang.
        </Card>
      ) : data?.role === "BUYER" ? (
        <BuyerDashboard data={data} />
      ) : (
        <FarmerDashboard data={data} />
      )}
    </AppShell>
  );
}

type DashboardShortcut = {
  href: string;
  label: string;
  icon: LucideIcon;
};

const FARMER_SHORTCUTS: DashboardShortcut[] = [
  { href: "/cultivation", label: "Budidaya", icon: Sprout },
  { href: "/finances", label: "Keuangan", icon: Wallet },
  { href: "/marketplace", label: "Pasar", icon: Store },
  { href: "/purchase-orders", label: "Pesanan", icon: ClipboardList },
  { href: "/harvest", label: "Panen & Kirim", icon: Truck },
  { href: "/reports", label: "Laporan", icon: BarChart3 },
];

const BUYER_SHORTCUTS: DashboardShortcut[] = [
  { href: "/marketplace", label: "Marketplace", icon: Store },
  { href: "/purchase-orders", label: "Pesanan", icon: ClipboardList },
  { href: "/harvest", label: "Pengiriman", icon: Truck },
  { href: "/reports", label: "Laporan", icon: BarChart3 },
];

function DashboardShortcuts({ items }: { items: DashboardShortcut[] }) {
  return (
    <section
      aria-label="Pintasan fitur"
      className="sm:hidden rounded-2xl liquid-glass p-2"
    >
      <h2 className="text-xs font-bold text-charcoal mb-1.5">Pintasan Fitur</h2>
      <nav className="grid grid-cols-6 gap-1" aria-label="Fitur dashboard">
        {items.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            aria-label={label}
            className="flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-xl border border-white/75 bg-white/55 px-0.5 py-2 text-center transition hover:bg-white/90 active:scale-95 sm:gap-1 sm:px-1 sm:py-2"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-limefresh/55 text-forest sm:h-7 sm:w-7">
              <Icon className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
            </span>
            <span className="w-full truncate text-[9px] font-semibold leading-tight text-[#2D4852]">
              {label}
            </span>
          </Link>
        ))}
      </nav>
    </section>
  );
}

function FarmerDashboard({ data }: { data: any }) {
  const qc = useQueryClient();
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsTracking, setGpsTracking] = useState(false);
  const [gpsMessage, setGpsMessage] = useState<string | null>(null);
  const [devicePosition, setDevicePosition] = useState<{
    latitude: number;
    longitude: number;
    accuracy: number;
    updatedAt: number;
  } | null>(null);
  const latestDevicePosition = useRef<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const gpsWatchId = useRef<number | null>(null);
  const gpsUpdateInFlight = useRef(false);
  const lastWeatherRefreshAt = useRef(0);
  const lastWeatherAttemptAt = useRef(0);
  const gpsStartNotified = useRef(false);
  const gpsErrorNotified = useRef(false);

  const refreshWeatherForPosition = useCallback(
    async (position: { latitude: number; longitude: number }) => {
      const result: any = await apiRequest(
        `/farms/weather?lat=${position.latitude}&lon=${position.longitude}`
      );
      qc.setQueryData(["dashboard-summary"], (current: any) =>
        current ? { ...current, weather: result.weather } : current
      );
      lastWeatherRefreshAt.current = Date.now();
    },
    [qc]
  );

  useEffect(
    () => () => {
      if (gpsWatchId.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(gpsWatchId.current);
      }
    },
    []
  );

  useEffect(() => {
    if (!gpsTracking) return;
    const intervalId = window.setInterval(async () => {
      const position = latestDevicePosition.current;
      if (!position || gpsUpdateInFlight.current) return;
      gpsUpdateInFlight.current = true;
      lastWeatherAttemptAt.current = Date.now();
      try {
        await refreshWeatherForPosition(position);
        setGpsMessage(null);
      } catch (err: any) {
        const message = err?.message || "Gagal memperbarui referensi cuaca BMKG.";
        setGpsMessage(`GPS tetap aktif; ${message}`);
      } finally {
        gpsUpdateInFlight.current = false;
      }
    }, 5 * 60_000);
    return () => window.clearInterval(intervalId);
  }, [gpsTracking, refreshWeatherForPosition]);

  const handleToggleGps = () => {
    if (gpsTracking) {
      if (gpsWatchId.current !== null) navigator.geolocation.clearWatch(gpsWatchId.current);
      gpsWatchId.current = null;
      gpsStartNotified.current = false;
      setGpsLoading(false);
      setGpsTracking(false);
      setGpsMessage("Pelacakan perangkat dihentikan. Koordinat lahan tersimpan tidak berubah.");
      toast.success("Pelacakan GPS dihentikan. Koordinat lahan tidak diubah.");
      return;
    }
    const supportError = getGeolocationSupportError();
    if (supportError) {
      setGpsMessage(supportError);
      toast.error(supportError);
      return;
    }
    lastWeatherRefreshAt.current = 0;
    lastWeatherAttemptAt.current = 0;
    gpsErrorNotified.current = false;
    setGpsLoading(true);
    setGpsTracking(true);
    setGpsMessage("Meminta izin dan mencari lokasi dari perangkat ini...");
    try {
      gpsWatchId.current = navigator.geolocation.watchPosition(
      async (pos) => {
        const position = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          updatedAt: pos.timestamp,
        };
        latestDevicePosition.current = position;
        setDevicePosition(position);
        const now = Date.now();
        if (
          gpsUpdateInFlight.current ||
          now - lastWeatherRefreshAt.current < 5 * 60_000 ||
          now - lastWeatherAttemptAt.current < 30_000
        ) {
          setGpsLoading(false);
          return;
        }
        gpsUpdateInFlight.current = true;
        lastWeatherAttemptAt.current = now;
        try {
          await refreshWeatherForPosition(position);
          if (!gpsStartNotified.current) {
            toast.success("GPS perangkat aktif. Cuaca mengacu pada prakiraan BMKG terdekat.");
            gpsStartNotified.current = true;
          }
          setGpsLoading(false);
          setGpsMessage(null);
        } catch (err: any) {
          const message = err?.message || "Gagal memperbarui referensi cuaca BMKG.";
          toast.error(message);
          setGpsLoading(false);
          setGpsMessage(`Lokasi perangkat terbaca, tetapi ${message}`);
        } finally {
          gpsUpdateInFlight.current = false;
        }
      },
      (error) => {
        const message = getGeolocationErrorMessage(error);
        setGpsMessage(message);
        setGpsLoading(false);
        if (error.code === error.PERMISSION_DENIED) {
          if (gpsWatchId.current !== null) navigator.geolocation.clearWatch(gpsWatchId.current);
          gpsWatchId.current = null;
          setGpsTracking(false);
          gpsStartNotified.current = false;
          toast.error(message);
        } else if (!gpsErrorNotified.current) {
          gpsErrorNotified.current = true;
          toast.error(message);
        }
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 60_000 }
      );
    } catch (err: any) {
      setGpsLoading(false);
      setGpsTracking(false);
      const message = err?.message || "Browser gagal memulai pelacakan lokasi.";
      setGpsMessage(message);
      toast.error(message);
    }
  };

  const kpis = data.kpis;
  const kpiCards = [
    {
      label: "Total Lahan Aktif",
      value: `${kpis.total_active_land_ha} ha`,
      desc: "Luas lahan produktif terdaftar.",
      href: "/cultivation",
      icon: MapPin,
    },
    {
      label: "Proyek Budidaya Aktif",
      value: String(kpis.active_projects_count),
      desc: "Proyek yang sedang berjalan musim ini.",
      href: "/cultivation",
      icon: Sprout,
    },
    {
      label: "Total Biaya Operasional",
      value: formatRupiah(kpis.total_operational_costs),
      desc: "Akumulasi seluruh pengeluaran tercatat.",
      href: "/finances",
      icon: Wallet,
    },
    {
      label: "Estimasi Pendapatan",
      value: formatRupiah(kpis.estimated_revenue),
      desc: "Proyeksi kotor dari target & hasil panen.",
      href: "/finances",
      icon: TrendingUp,
    },
    {
      label: "Estimasi Keuntungan Bersih",
      value: formatRupiah(kpis.estimated_net_profit),
      desc: "Perkiraan pendapatan dikurangi seluruh biaya.",
      href: "/reports",
      icon: TrendingUp,
      highlight: true,
    },
    {
      label: "Purchase Order Aktif",
      value: String(kpis.active_po_count),
      desc: "Penawaran, negosiasi, dan kontrak berjalan.",
      href: "/purchase-orders",
      icon: ClipboardList,
    },
  ];

  const weatherBadge = DATA_TYPE_LABELS[data.weather?.data_type || "SAMPLE"];

  return (
    <div className="space-y-4 sm:space-y-6 dashboard-card-surfaces">
      <DashboardShortcuts items={FARMER_SHORTCUTS} />

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-2 xl:grid-cols-3 gap-2 sm:gap-4">
        {kpiCards.map((c) => {
          const Icon = c.icon;
          return (
            <Link key={c.label} href={c.href}>
              <Card
                className={`p-2.5 sm:p-5 h-full transition hover:-translate-y-0.5 ${
                  c.highlight
                    ? "liquid-glass-dark text-white hover:border-limefresh/60"
                    : "hover:border-white/95"
                }`}
              >
                <div className="flex items-start justify-between">
                  <div
                    className={`w-7 h-7 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl flex items-center justify-center ${
                      c.highlight
                        ? "bg-limefresh text-forest-800"
                        : "bg-forest-50 text-forest"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 sm:w-5 sm:h-5" />
                  </div>
                  <ArrowUpRight
                    className={`w-4 h-4 ${
                      c.highlight ? "text-white/80" : "text-[#354F58]"
                    }`}
                  />
                </div>
                <div
                  className={`text-[9px] sm:text-xs font-medium mt-1.5 sm:mt-3 leading-tight ${
                    c.highlight ? "text-white/90" : "text-[#2D4852]"
                  }`}
                >
                  {c.label}
                </div>
                <div
                  className={`text-base sm:text-2xl font-extrabold tabular-nums mt-0.5 sm:mt-1 tracking-tight leading-tight break-words ${
                    c.highlight ? "text-limefresh" : "text-charcoal"
                  }`}
                >
                  {c.value}
                </div>
                <div
                  className={`text-[8px] sm:text-[11px] mt-0.5 sm:mt-1 leading-tight line-clamp-2 ${
                    c.highlight ? "text-white/85" : "text-[#354F58]"
                  }`}
                >
                  {c.desc}
                </div>
              </Card>
            </Link>
          );
        })}
      </div>

      {/* Main Chart + Weather Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-8 p-4 sm:p-6">
          <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4">
            <div>
              <h2 className="text-sm font-bold text-charcoal">
                Perbandingan Biaya vs Pendapatan per Proyek
              </h2>
              <p className="text-xs text-[#2D4852]">
                Dihitung langsung dari catatan biaya operasional dan proyeksi panen.
              </p>
            </div>
            <Link href="/finances">
              <Button variant="outline" size="sm">Kelola Biaya</Button>
            </Link>
          </div>
          <div className="h-48 sm:h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.finance_chart || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#DCE8D3" />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: "#204654" }} />
                <YAxis
                  tick={{ fontSize: 11, fill: "#354F58" }}
                  tickFormatter={(v) => `${Math.round(v / 1_000_000)}jt`}
                />
                <Tooltip
                  formatter={(value: any) => formatRupiah(Number(value))}
                  contentStyle={{ borderRadius: 12, borderColor: "#DCE8D3", fontSize: 12 }}
                />
                <Bar dataKey="biaya" name="Biaya Operasional" fill="#A9E0F1" radius={[6, 6, 0, 0]} />
                <Bar dataKey="pendapatan" name="Estimasi Pendapatan" fill="#204654" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="lg:col-span-4 p-4 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CloudRain className="w-5 h-5 text-agro" />
                <h2 className="text-sm font-bold text-charcoal">Cuaca Lahan</h2>
              </div>
              <Badge className={weatherBadge.className}>{weatherBadge.label}</Badge>
            </div>
            <div className="text-xs text-[#2D4852] mt-1">{data.weather?.location}</div>
            <div className="flex items-end gap-3 mt-3 sm:mt-4">
              <div className="text-3xl sm:text-4xl font-extrabold text-forest tabular-nums">
                {data.weather?.temperature_c}°C
              </div>
              <div className="text-xs text-[#2D4852] pb-1">
                Kelembapan {data.weather?.humidity_pct}%
              </div>
            </div>
            <div className="text-xs font-semibold text-charcoal mt-2">
              {data.weather?.condition}
            </div>
            <p className="text-xs text-[#253F49] leading-relaxed mt-2 bg-white/60 p-3 rounded-xl border border-white/80">
              {data.weather?.advisory}
            </p>
            <Button
              variant="outline"
              size="sm"
              className="w-full mt-3"
              onClick={handleToggleGps}
            >
              <LocateFixed className="w-3.5 h-3.5 text-forest" />
              {gpsLoading
                ? "Mencari lokasi perangkat..."
                : gpsTracking
                ? "Hentikan Pelacakan Perangkat"
                : "Aktifkan GPS Perangkat"}
            </Button>
            {gpsMessage && (
              <p className="text-[10px] text-amber-800 bg-amber-50/80 rounded-lg p-2 mt-2">
                {gpsMessage}
              </p>
            )}
          </div>
          <details className="mt-3 border-t border-[#DCE8D3] pt-2.5">
            <summary className="cursor-pointer text-[10px] font-semibold text-[#3E5B65]">
              Detail GPS & sumber cuaca
            </summary>
            <div className="mt-2 space-y-1 text-[10px] text-[#3E5B65]">
              <p>
                Izinkan lokasi untuk situs ini dan biarkan halaman terbuka. GPS hanya dipakai sementara; koordinat lahan tersimpan tidak diubah.
              </p>
              {devicePosition ? (
                <div className="font-mono">
                  {gpsTracking ? "Posisi perangkat" : "Posisi terakhir"}:{" "}
                  {devicePosition.latitude.toFixed(5)}, {devicePosition.longitude.toFixed(5)}
                  {" • "}akurasi ±{Math.round(devicePosition.accuracy)} m
                  {" • "}fix {new Date(devicePosition.updatedAt).toLocaleTimeString("id-ID")}
                </div>
              ) : data.weather?.latitude && data.weather?.longitude ? (
                <div className="font-mono">
                  Koordinat lahan tersimpan (bukan posisi live): {Number(data.weather.latitude).toFixed(4)}, {Number(data.weather.longitude).toFixed(4)}
                </div>
              ) : null}
              <div>
                Cuaca: {data.weather?.source}; referensi terdekat ±{data.weather?.distance_to_station_km} km.
              </div>
              <div>
                Prakiraan wilayah, bukan pengukuran sensor langsung di lahan.
                {data.weather?.retrieved_at &&
                  ` Diperbarui ${new Date(data.weather.retrieved_at).toLocaleTimeString("id-ID")}.`}
              </div>
            </div>
          </details>
        </Card>
      </div>

      {/* Bottom Row: Active Projects & POs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card className="p-4 sm:p-6">
          <div className="flex items-center justify-between mb-3 sm:mb-4">
            <h2 className="text-sm font-bold text-charcoal">Proyek Budidaya Anda</h2>
            <Link href="/cultivation" className="text-xs font-semibold text-forest hover:underline">
              Lihat Semua
            </Link>
          </div>
          <div className="space-y-3">
            {(data.projects || []).slice(0, 3).map((p: any) => {
              const st = PROJECT_STATUS_STYLES[p.status] || { label: p.status_label, className: "bg-slate-100 text-slate-700" };
              return (
                <Link
                  key={p.id}
                  href={`/cultivation/detail?id=${p.id}`}
                  className="block p-3.5 rounded-xl border border-[#DCE8D3] hover:border-agro/50 transition"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-charcoal truncate">{p.name}</div>
                      <div className="text-xs text-[#2D4852] mt-0.5">
                        {p.area_hectares} ha • Est. Panen {formatDateID(p.estimated_harvest_date)}
                      </div>
                    </div>
                    <Badge className={st.className}>{st.label}</Badge>
                  </div>
                  <div className="mt-2.5 flex items-center gap-3">
                    <div className="flex-1 h-2 bg-mutedbg rounded-full overflow-hidden">
                      <div
                        className="h-full bg-agro rounded-full transition-all"
                        style={{ width: `${p.progress_percent}%` }}
                      />
                    </div>
                    <span className="text-[11px] font-mono font-semibold text-forest">
                      {p.progress_percent}%
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </Card>

        <Card className="p-4 sm:p-6">
          <div className="flex items-center justify-between mb-3 sm:mb-4">
            <h2 className="text-sm font-bold text-charcoal">Purchase Order Terbaru</h2>
            <Link href="/purchase-orders" className="text-xs font-semibold text-forest hover:underline">
              Kelola PO
            </Link>
          </div>
          <div className="space-y-3">
            {(data.active_pos || []).map((po: any) => {
              const st = PO_STATUS_STYLES[po.status] || { label: po.status_label, className: "bg-slate-100" };
              return (
                <div
                  key={po.id}
                  className="p-3.5 rounded-xl border border-[#DCE8D3] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-forest">{po.po_number}</span>
                      <Badge className={st.className}>{st.label}</Badge>
                    </div>
                    <div className="text-xs text-[#2D4852] mt-1 truncate">
                      {po.commodity} • {po.quantity_kg} kg @ {formatRupiah(po.offered_price_per_kg)}/kg
                    </div>
                  </div>
                  <Link
                    href={`/ai-assistant?po_id=${po.id}&prompt=${encodeURIComponent(
                      `Analisis apakah harga ${po.po_number} (${po.commodity} ${po.quantity_kg} kg @ ${formatRupiah(po.offered_price_per_kg)}/kg) menguntungkan dan berikan rekomendasi.`
                    )}`}
                  >
                    <Button variant="outline" size="sm">
                      <Bot className="w-3.5 h-3.5" />
                      Analisis AI
                    </Button>
                  </Link>
                </div>
              );
            })}
          </div>
        </Card>
      </div>
    </div>
  );
}

function BuyerDashboard({ data }: { data: any }) {
  const k = data.kpis;
  return (
    <div className="space-y-4 sm:space-y-6 dashboard-card-surfaces">
      <DashboardShortcuts items={BUYER_SHORTCUTS} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        {[
          { label: "Total PO Dibuat", value: k.total_po, icon: ClipboardList },
          { label: "PO Aktif", value: k.active_po_count, icon: TrendingUp },
          { label: "Pengiriman Berjalan", value: k.pending_deliveries, icon: Truck },
          { label: "Nilai Komitmen", value: formatRupiah(k.total_purchase_value), icon: Wallet },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label} className="p-2.5 sm:p-5">
              <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-forest-50 text-forest flex items-center justify-center">
                <Icon className="w-3.5 h-3.5 sm:w-5 sm:h-5" />
              </div>
              <div className="text-[9px] sm:text-xs text-[#2D4852] mt-1.5 sm:mt-3 leading-tight">{item.label}</div>
              <div className="text-base sm:text-2xl font-extrabold text-charcoal tabular-nums mt-0.5 sm:mt-1 leading-tight break-words">
                {item.value}
              </div>
            </Card>
          );
        })}
      </div>

      <Card className="p-4 sm:p-6">
        <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4">
          <h2 className="text-sm font-bold text-charcoal">Daftar Purchase Order Anda</h2>
          <Link href="/marketplace">
            <Button variant="primary" size="sm">Buat PO Baru</Button>
          </Link>
        </div>
        <div className="space-y-3">
          {(data.recent_pos || []).map((po: any) => {
            const st = PO_STATUS_STYLES[po.status] || { label: po.status_label, className: "bg-slate-100" };
            return (
              <div key={po.id} className="p-3.5 rounded-xl border border-[#DCE8D3] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-mono text-xs font-bold text-forest">{po.po_number}</div>
                  <div className="text-xs text-[#2D4852] mt-0.5">
                    {po.commodity} • {po.quantity_kg} kg @ {formatRupiah(po.offered_price_per_kg)}/kg
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm font-bold tabular-nums">{formatRupiah(po.total_value)}</span>
                  <Badge className={st.className}>{st.label}</Badge>
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
