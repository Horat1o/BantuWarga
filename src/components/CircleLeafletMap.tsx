import { memo, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
} from 'lucide-react';
import type { LocationHistoryPoint } from '../models/locationHistoryPoint';
import { isMemberLowBattery, type MemberLocation } from '../models/memberLocation';
import {
  formatMemberDisplayName,
  getMapTileContainerClass,
  getMapTileUrl,
  stripSelfSuffix,
} from '../utils/circleHelpers';
import { formatBatteryBadgeText } from '../utils/batteryHelpers';
import {
  buildFacilityDirectionsUrl,
  buildFacilityTelHref,
  formatFacilityDistance,
  type EmergencyFacilityWithDistance,
} from '../utils/facilityHelpers';
import type { ActiveSosBeaconWithDistance } from '../utils/sosBeaconHelpers';
import { calculateHaversineMeters } from '../utils/firebaseHelpers';

interface CircleLeafletMapProps {
  centerLat: number;
  centerLng: number;
  zoom?: number;
  isDark: boolean;
  currentUserId: string;
  flyToTarget?: { lat: number; lng: number; zoom: number; nonce: number } | null;
  members: MemberLocation[];
  historyMember: MemberLocation | null;
  historyPoints: LocationHistoryPoint[];
  onSelectMember: (member: MemberLocation) => void;
  facilities?: EmergencyFacilityWithDistance[];
  showFacilities?: boolean;
  activeSosBeacons?: ActiveSosBeaconWithDistance[];
  onSelectActiveSos?: (beacon: ActiveSosBeaconWithDistance) => void;
  /** Dipanggil saat marker gabungan (≥2 anggota berdekatan) diketuk. */
  onSelectMemberCluster?: (members: MemberLocation[]) => void;
  /** Radius lingkaran merah SOS komunitas (meter). */
  communityRadiusMeters?: number;
}

/** Jarak maksimum antar anggota agar dianggap satu titik (meter). */
const MEMBER_CLUSTER_RADIUS_METERS = 30;

/** Jumlah maksimal indikator tepi peta yang dirender sekaligus. */
const MAX_EDGE_INDICATORS = 6;

interface EdgeMemberIndicator {
  member: MemberLocation;
  leftPct: number;
  topPct: number;
  side: 'top' | 'bottom' | 'left' | 'right';
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildFacilityDivIcon(
  facility: EmergencyFacilityWithDistance,
  isDark: boolean,
): L.DivIcon {
  const isIgd = facility.kategori === 'IGD';
  const badgeBg = isIgd ? '#DC2626' : '#EA580C';
  const borderColor = isDark ? '#0F172A' : '#FFFFFF';
  const labelBg = isDark ? '#0F172A' : '#FFFFFF';
  const labelText = isDark ? '#F8FAFC' : '#0F172A';
  const labelBorder = isDark ? '#334155' : '#E2E8F0';
  const shortTag = isIgd ? 'IGD' : 'DAMKAR';

  const svgIcon = isIgd
    ? `<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M11 2a2 2 0 0 0-2 2v5H4a2 2 0 0 0-2 2v2c0 1.1.9 2 2 2h5v5c0 1.1.9 2 2 2h2a2 2 0 0 0 2-2v-5h5a2 2 0 0 0 2-2v-2a2 2 0 0 0-2-2h-5V4a2 2 0 0 0-2-2h-2z"/></svg>`
    : `<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>`;

  const html = `
    <div style="display:flex;flex-direction:column;align-items:center;cursor:pointer;user-select:none;width:82px;">
      <div style="width:28px;height:28px;border-radius:10px;background:${badgeBg};border:2px solid ${borderColor};display:flex;align-items:center;justify-content:center;box-shadow:0 3px 8px rgba(15,23,42,0.32);">
        ${svgIcon}
      </div>
      <div style="margin-top:2px;padding:1px 5px;border-radius:5px;background:${labelBg};border:1px solid ${labelBorder};font-size:9px;font-weight:800;letter-spacing:0.03em;color:${labelText};white-space:nowrap;box-shadow:0 1px 3px rgba(15,23,42,0.2);">
        ${shortTag}
      </div>
    </div>
  `;

  return L.divIcon({
    html,
    className: 'bw-facility-marker-wrapper',
    iconSize: [82, 48],
    iconAnchor: [41, 20],
    popupAnchor: [0, -18],
  });
}

function buildFacilityPopupHtml(
  facility: EmergencyFacilityWithDistance,
  isDark: boolean,
): string {
  const isIgd = facility.kategori === 'IGD';
  const categoryLabel = isIgd ? 'IGD Rumah Sakit' : 'Pos Damkar';
  const categoryColor = isIgd
    ? isDark
      ? '#FDA4AF'
      : '#BE123C'
    : isDark
      ? '#FDBA74'
      : '#C2410C';
  const titleColor = isDark ? '#F8FAFC' : '#0F172A';
  const metaColor = isDark ? '#CBD5E1' : '#475569';
  const telBtnBg = isDark ? '#1E293B' : '#F1F5F9';
  const telBtnText = isDark ? '#F8FAFC' : '#0F172A';
  const routeBtnBg = isDark ? '#F8FAFC' : '#0F172A';
  const routeBtnText = isDark ? '#0F172A' : '#FFFFFF';

  const telHref = escapeHtml(buildFacilityTelHref(facility.telepon));
  const routeHref = escapeHtml(
    buildFacilityDirectionsUrl(facility.koordinat.lat, facility.koordinat.lng),
  );
  const distText = escapeHtml(formatFacilityDistance(facility.distanceMeters));

  return `
    <div style="min-width:210px;max-width:240px;font-family:inherit;">
      <p style="margin:0;font-size:11px;font-weight:700;color:${categoryColor};">
        ${escapeHtml(categoryLabel)} · ${escapeHtml(facility.wilayah)} · ${distText}
      </p>
      <h4 style="margin:4px 0 0;font-size:13px;font-weight:800;color:${titleColor};line-height:1.3;">
        ${escapeHtml(facility.nama)}
      </h4>
      <p style="margin:4px 0 10px;font-size:11px;color:${metaColor};line-height:1.35;">
        ${escapeHtml(facility.alamat)}
      </p>
      <div style="display:flex;gap:6px;">
        <a href="${telHref}" style="flex:1;padding:7px 8px;border-radius:9px;background:${telBtnBg};color:${telBtnText};font-size:11px;font-weight:700;text-align:center;text-decoration:none;display:inline-block;">
          Telepon
        </a>
        <a href="${routeHref}" target="_blank" rel="noopener noreferrer" style="flex:1;padding:7px 8px;border-radius:9px;background:${routeBtnBg};color:${routeBtnText};font-size:11px;font-weight:700;text-align:center;text-decoration:none;display:inline-block;">
          Rute Maps
        </a>
      </div>
    </div>
  `;
}

function buildMemberDivIcon(
  m: MemberLocation,
  currentUserId: string,
  isDark: boolean,
): L.DivIcon {
  const lowBat = isMemberLowBattery(m);
  const cleanName = stripSelfSuffix(m.name) || 'Anggota';
  const displayName = formatMemberDisplayName(m, currentUserId);
  const firstName = escapeHtml(cleanName.split(/\s+/)[0] || 'Anggota');
  const isSelf = m.userId === currentUserId;
  const labelText = isSelf ? `${firstName} (Saya)` : firstName;

  const bubbleBg = isDark ? '#0F172A' : '#FFFFFF';
  const bubbleBorder = m.isEmergency
    ? '#DC2626'
    : lowBat
      ? '#D97706'
      : isDark
        ? '#334155'
        : '#E2E8F0';
  const labelColor = isDark ? '#F8FAFC' : '#0F172A';
  const metaColor = isDark ? '#CBD5E1' : '#475569';
  const batteryColor = lowBat
    ? isDark
      ? '#FBBF24'
      : '#B45309'
    : m.isEmergency
      ? '#DC2626'
      : metaColor;

  const initial = escapeHtml((displayName[0] || '?').toUpperCase());

  const avatarInner = m.avatarPath
    ? `<img src="${escapeHtml(m.avatarPath)}" alt="${firstName}" style="width:30px;height:30px;border-radius:9999px;object-fit:cover;display:block;" />`
    : `<div style="width:30px;height:30px;border-radius:9999px;background:${escapeHtml(m.avatarColorHex || '#0F172A')};color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:12px;">${initial}</div>`;

  const pulseClass = m.isEmergency ? 'animate-pulse' : '';

  const batteryLabel = escapeHtml(
    formatBatteryBadgeText(m.batteryLevel, m.isCharging),
  );

  // Bubble komik: kotak membulat + ekor ::after (di index.css) yang mengerucut
  // tepat ke titik koordinat anggota (iconAnchor di ujung bawah ekor).
  const html = `
    <div class="bw-member-bubble ${pulseClass}" style="width:132px;--bw-bubble-bg:${bubbleBg};--bw-bubble-border:${bubbleBorder};">
      <div style="display:flex;align-items:center;gap:7px;">
        <div style="flex-shrink:0;padding:2px;border-radius:9999px;background:${bubbleBg};border:2px solid ${bubbleBorder};box-shadow:0 1px 4px rgba(15,23,42,0.25);">
          ${avatarInner}
        </div>
        <div style="min-width:0;flex:1;">
          <div style="font-size:11px;font-weight:800;color:${labelColor};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:84px;">${labelText}</div>
          <div style="margin-top:1px;font-size:9px;font-weight:700;color:${batteryColor};white-space:nowrap;">${batteryLabel}</div>
        </div>
      </div>
    </div>
  `;

  return L.divIcon({
    html,
    className: 'bw-member-marker-wrapper',
    iconSize: [132, 52],
    // Ujung ekor (9px di bawah bubble) menempel persis di koordinat.
    iconAnchor: [66, 61],
  });
}

/**
 * Ikon untuk ≥2 anggota yang berada di titik sama/berdekatan: avatar wakil titik
 * plus bubble jumlah orang, supaya marker tidak saling menumpuk.
 */
function buildMemberClusterDivIcon(
  clusterMembers: MemberLocation[],
  currentUserId: string,
  isDark: boolean,
): L.DivIcon {
  const anchor = clusterMembers[0];
  const count = clusterMembers.length;
  const anyEmergency = clusterMembers.some((m) => m.isEmergency);
  const lowBat = clusterMembers.some((m) => isMemberLowBattery(m));
  const displayName = formatMemberDisplayName(anchor, currentUserId);
  const firstName = escapeHtml(displayName.split(/\s+/)[0] || 'Anggota');
  const initial = escapeHtml((displayName[0] || '?').toUpperCase());

  const ringColor = anyEmergency
    ? '#DC2626'
    : lowBat
      ? '#D97706'
      : isDark
        ? '#E2E8F0'
        : '#0F172A';
  const badgeBg = isDark ? '#0F172A' : '#FFFFFF';
  const badgeText = isDark ? '#F8FAFC' : '#0F172A';

  const avatarInner = anchor.avatarPath
    ? `<img src="${escapeHtml(anchor.avatarPath)}" alt="${firstName}" style="width:36px;height:36px;border-radius:9999px;object-fit:cover;display:block;" />`
    : `<div style="width:36px;height:36px;border-radius:9999px;background:${escapeHtml(anchor.avatarColorHex || '#0F172A')};color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:13px;">${initial}</div>`;

  const html = `
    <div class="bw-cluster-bubble" style="width:156px;--bw-bubble-bg:${badgeBg};--bw-bubble-border:${isDark ? '#334155' : '#E2E8F0'};">
      <div style="display:flex;align-items:center;gap:7px;">
        <div style="position:relative;flex-shrink:0;padding:2px;border-radius:9999px;background:${badgeBg};border:2px solid ${ringColor};box-shadow:0 1px 4px rgba(15,23,42,0.25);">
          ${avatarInner}
          <span style="position:absolute;top:-7px;right:-9px;min-width:21px;height:21px;padding:0 5px;border-radius:9999px;background:#DC2626;color:#FFFFFF;font-size:11px;font-weight:800;display:flex;align-items:center;justify-content:center;border:2px solid ${isDark ? '#0F172A' : '#FFFFFF'};box-shadow:0 1px 4px rgba(15,23,42,0.35);">${count}</span>
        </div>
        <div style="min-width:0;flex:1;">
          <div style="font-size:11px;font-weight:800;color:${badgeText};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:96px;">${firstName} +${count - 1}</div>
          <div style="margin-top:1px;font-size:9px;font-weight:700;color:${isDark ? '#CBD5E1' : '#475569'};white-space:nowrap;">${count} anggota</div>
        </div>
      </div>
    </div>
  `;

  return L.divIcon({
    html,
    className: 'bw-member-marker-wrapper',
    iconSize: [156, 52],
    iconAnchor: [78, 61],
  });
}

/** Kelompokkan anggota yang koordinatnya berdekatan menjadi satu titik. */
function clusterMembersByProximity(members: MemberLocation[]): Array<{
  key: string;
  anchor: MemberLocation;
  members: MemberLocation[];
}> {
  const clusters: Array<{
    key: string;
    anchor: MemberLocation;
    members: MemberLocation[];
  }> = [];

  for (const member of members) {
    const existing = clusters.find(
      (cluster) =>
        calculateHaversineMeters(
          cluster.anchor.latitude,
          cluster.anchor.longitude,
          member.latitude,
          member.longitude,
        ) <= MEMBER_CLUSTER_RADIUS_METERS,
    );
    if (existing) {
      existing.members.push(member);
    } else {
      clusters.push({
        key: `cluster:${member.userId}`,
        anchor: member,
        members: [member],
      });
    }
  }

  return clusters;
}

function buildSosBeaconDivIcon(
  beacon: ActiveSosBeaconWithDistance,
  isDark: boolean,
): L.DivIcon {
  const victimName =
    beacon.medicalCard?.fullName?.trim().split(/\s+/)[0] || 'Warga';
  const bloodType = beacon.medicalCard?.bloodType?.trim();
  const label = bloodType
    ? `SOS · ${victimName} (${bloodType})`
    : `SOS · ${victimName}`;
  const safeLabel = escapeHtml(label);
  const borderColor = isDark ? '#0F172A' : '#FFFFFF';
  const badgeBg = '#B91C1C';

  const html = `
    <div style="display:flex;flex-direction:column;align-items:center;cursor:pointer;user-select:none;width:144px;">
      <div style="position:relative;width:44px;height:44px;display:flex;align-items:center;justify-content:center;">
        <span class="bw-sos-pulse-ring" style="position:absolute;inset:0;border-radius:9999px;background:rgba(220,38,38,0.45);border:2px solid #EF4444;"></span>
        <div style="position:relative;width:32px;height:32px;border-radius:9999px;background:#DC2626;border:2.5px solid ${borderColor};display:flex;align-items:center;justify-content:center;box-shadow:0 4px 12px rgba(220,38,38,0.55);">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/></svg>
        </div>
      </div>
      <div style="margin-top:2px;padding:2px 7px;border-radius:7px;background:${badgeBg};border:1px solid ${borderColor};font-size:10px;font-weight:800;letter-spacing:0.02em;color:#FFFFFF;white-space:nowrap;max-width:140px;overflow:hidden;text-overflow:ellipsis;box-shadow:0 2px 6px rgba(15,23,42,0.35);">
        ${safeLabel}
      </div>
    </div>
  `;

  return L.divIcon({
    html,
    className: 'bw-sos-beacon-wrapper',
    iconSize: [144, 68],
    iconAnchor: [72, 24],
  });
}

export const CircleLeafletMap = memo(function CircleLeafletMap({
  centerLat,
  centerLng,
  zoom = 15.5,
  isDark,
  currentUserId,
  flyToTarget,
  members,
  historyMember,
  historyPoints,
  onSelectMember,
  facilities = [],
  showFacilities = true,
  activeSosBeacons = [],
  onSelectActiveSos,
  onSelectMemberCluster,
  communityRadiusMeters = 300,
}: CircleLeafletMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const facilityLayerRef = useRef<L.LayerGroup | null>(null);
  const sosRadiusLayerRef = useRef<L.LayerGroup | null>(null);
  const sosRadiusRef = useRef<Map<string, L.Circle>>(new Map());
  const facilityMarkerRef = useRef<
    Map<string, { marker: L.Marker; signature: string }>
  >(new Map());
  const memberLayerRef = useRef<L.LayerGroup | null>(null);
  const sosBeaconLayerRef = useRef<L.LayerGroup | null>(null);
  const markerInstancesRef = useRef<
    Map<string, { marker: L.Marker; signature: string; members: MemberLocation[] }>
  >(new Map());
  const sosMarkerInstancesRef = useRef<
    Map<
      string,
      { marker: L.Marker; signature: string; beacon: ActiveSosBeaconWithDistance }
    >
  >(new Map());
  const historyLayerRef = useRef<L.LayerGroup | null>(null);
  const onSelectMemberRef = useRef(onSelectMember);
  onSelectMemberRef.current = onSelectMember;
  const onSelectActiveSosRef = useRef(onSelectActiveSos);
  onSelectActiveSosRef.current = onSelectActiveSos;
  const onSelectMemberClusterRef = useRef(onSelectMemberCluster);
  onSelectMemberClusterRef.current = onSelectMemberCluster;
  const [mapBoundsState, setMapBoundsState] = useState<L.LatLngBounds | null>(
    null,
  );
  const [viewportSize, setViewportSize] = useState({ w: 0, h: 0 });
  const [edgeIndicators, setEdgeIndicators] = useState<EdgeMemberIndicator[]>(
    [],
  );
  const initialConfigRef = useRef({
    lat: centerLat,
    lng: centerLng,
    zoom,
  });

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const { lat, lng, zoom: initialZoom } = initialConfigRef.current;
    const map = L.map(containerRef.current, {
      center: [lat, lng],
      zoom: initialZoom,
      zoomControl: false,
      attributionControl: true,
    });

    tileLayerRef.current = L.tileLayer(getMapTileUrl(), {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    historyLayerRef.current = L.layerGroup().addTo(map);
    sosRadiusLayerRef.current = L.layerGroup().addTo(map);
    facilityLayerRef.current = L.layerGroup().addTo(map);
    memberLayerRef.current = L.layerGroup().addTo(map);
    sosBeaconLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const updateBounds = () => setMapBoundsState(map.getBounds());
    map.on('moveend zoomend resize', updateBounds);
    updateBounds();

    const markerMap = markerInstancesRef.current;
    const sosMarkerMap = sosMarkerInstancesRef.current;
    const facilityMap = facilityMarkerRef.current;
    const sosRadiusMap = sosRadiusRef.current;
    return () => {
      map.off('moveend zoomend resize', updateBounds);
      markerMap.clear();
      sosMarkerMap.clear();
      facilityMap.clear();
      sosRadiusMap.clear();
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      facilityLayerRef.current = null;
      sosRadiusLayerRef.current = null;
      memberLayerRef.current = null;
      sosBeaconLayerRef.current = null;
      historyLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current || !flyToTarget) return;
    mapRef.current.setView([flyToTarget.lat, flyToTarget.lng], flyToTarget.zoom, {
      animate: true,
    });
  }, [flyToTarget]);

  // Ukuran kontainer peta untuk menempatkan indikator tepi secara akurat.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () =>
      setViewportSize({ w: el.clientWidth, h: el.clientHeight });
    update();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(update);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  // Indikator tepi peta untuk anggota di luar jangkauan tampilan saat ini.
  useEffect(() => {
    const map = mapRef.current;
    const bounds = mapBoundsState;
    if (!map || !bounds || viewportSize.w === 0 || viewportSize.h === 0) {
      setEdgeIndicators([]);
      return;
    }

    const indicators: EdgeMemberIndicator[] = [];
    const centerX = viewportSize.w / 2;
    const centerY = viewportSize.h / 2;
    // Margin agar chip tetap berada di dalam tepi peta.
    const reachX = Math.max(0, centerX - 88);
    const reachY = Math.max(0, centerY - 108);

    for (const member of members) {
      if (member.userId === currentUserId) continue;
      if (bounds.contains([member.latitude, member.longitude])) continue;

      const point = map.latLngToContainerPoint([
        member.latitude,
        member.longitude,
      ]);
      const dx = point.x - centerX;
      const dy = point.y - centerY;
      const length = Math.hypot(dx, dy) || 1;
      const nx = dx / length;
      const ny = dy / length;

      const leftPct = Math.min(
        93,
        Math.max(7, ((centerX + nx * reachX) / viewportSize.w) * 100),
      );
      const topPct = Math.min(
        93,
        Math.max(7, ((centerY + ny * reachY) / viewportSize.h) * 100),
      );
      const side: EdgeMemberIndicator['side'] =
        Math.abs(nx) >= Math.abs(ny)
          ? nx >= 0
            ? 'right'
            : 'left'
          : ny >= 0
            ? 'bottom'
            : 'top';

      indicators.push({ member, leftPct, topPct, side });
    }

    // Prioritaskan anggota darurat, lalu batasi jumlah chip agar tidak ramai.
    indicators.sort(
      (a, b) => Number(b.member.isEmergency) - Number(a.member.isEmergency),
    );
    setEdgeIndicators(indicators.slice(0, MAX_EDGE_INDICATORS));
  }, [members, mapBoundsState, viewportSize, currentUserId]);

  useEffect(() => {
    const layer = facilityLayerRef.current;
    if (!layer) return;

    const store = facilityMarkerRef.current;

    if (!showFacilities || facilities.length === 0) {
      for (const entry of store.values()) {
        layer.removeLayer(entry.marker);
      }
      store.clear();
      return;
    }

    const activeIds = new Set<string>();

    for (const facility of facilities) {
      activeIds.add(facility.id);
      // Jarak dibulatkan per 100 m supaya popup hanya dibangun ulang ketika
      // posisi berubah cukup jauh, bukan pada setiap pembaruan GPS.
      const distanceBucket = Math.round(facility.distanceMeters / 100);
      const signature = [
        facility.nama,
        facility.kategori,
        facility.alamat,
        facility.telepon,
        isDark ? 'dark' : 'light',
        distanceBucket,
      ].join('|');

      const existing = store.get(facility.id);
      if (existing) {
        const currentLatLng = existing.marker.getLatLng();
        if (
          currentLatLng.lat !== facility.koordinat.lat ||
          currentLatLng.lng !== facility.koordinat.lng
        ) {
          existing.marker.setLatLng([
            facility.koordinat.lat,
            facility.koordinat.lng,
          ]);
        }
        if (existing.signature !== signature) {
          existing.marker.setIcon(buildFacilityDivIcon(facility, isDark));
          existing.marker.setPopupContent(
            buildFacilityPopupHtml(facility, isDark),
          );
          existing.signature = signature;
        }
      } else {
        const icon = buildFacilityDivIcon(facility, isDark);
        const marker = L.marker(
          [facility.koordinat.lat, facility.koordinat.lng],
          {
            icon,
            zIndexOffset: -100,
            title: facility.nama,
          },
        );
        marker.bindPopup(buildFacilityPopupHtml(facility, isDark), {
          maxWidth: 260,
          className: 'bw-facility-popup',
        });
        marker.addTo(layer);
        store.set(facility.id, { marker, signature });
      }
    }

    for (const [id, entry] of store) {
      if (!activeIds.has(id)) {
        layer.removeLayer(entry.marker);
        store.delete(id);
      }
    }
  }, [facilities, showFacilities, isDark]);

  useEffect(() => {
    const layer = historyLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    if (!historyMember || historyPoints.length === 0) return;

    const latLngs: L.LatLngExpression[] = historyPoints
      .slice()
      .reverse()
      .map((p) => [p.latitude, p.longitude]);

    if (latLngs.length >= 2) {
      L.polyline(latLngs, {
        color: isDark ? '#60A5FA' : '#2563EB',
        weight: 4,
        opacity: 0.9,
      }).addTo(layer);
    }

    for (const pt of latLngs) {
      L.circleMarker(pt, {
        radius: 5,
        fillColor: isDark ? '#60A5FA' : '#2563EB',
        color: isDark ? '#0F172A' : '#FFFFFF',
        weight: 1.5,
        fillOpacity: 1,
      }).addTo(layer);
    }
  }, [historyMember, historyPoints, isDark]);

  useEffect(() => {
    const layer = memberLayerRef.current;
    if (!layer) return;

    const activeIds = new Set<string>();
    const clusters = clusterMembersByProximity(members);

    for (const cluster of clusters) {
      activeIds.add(cluster.key);
      const anchor = cluster.anchor;
      const isCluster = cluster.members.length > 1;

      const signature = [
        cluster.members.map((m) => m.userId).join(','),
        cluster.members.some((m) => m.isEmergency) ? '1' : '0',
        cluster.members.some((m) => isMemberLowBattery(m)) ? '1' : '0',
        anchor.name,
        anchor.batteryLevel ?? 'na',
        anchor.isCharging ? '1' : '0',
        anchor.avatarPath ?? '',
        anchor.avatarColorHex,
        currentUserId,
        isDark ? 'dark' : 'light',
      ].join('|');

      const existing = markerInstancesRef.current.get(cluster.key);
      if (existing) {
        existing.members = cluster.members;
        const currentLatLng = existing.marker.getLatLng();
        if (
          currentLatLng.lat !== anchor.latitude ||
          currentLatLng.lng !== anchor.longitude
        ) {
          existing.marker.setLatLng([anchor.latitude, anchor.longitude]);
        }
        if (existing.signature !== signature) {
          existing.marker.setIcon(
            isCluster
              ? buildMemberClusterDivIcon(cluster.members, currentUserId, isDark)
              : buildMemberDivIcon(anchor, currentUserId, isDark),
          );
          existing.signature = signature;
        }
      } else {
        const icon = isCluster
          ? buildMemberClusterDivIcon(cluster.members, currentUserId, isDark)
          : buildMemberDivIcon(anchor, currentUserId, isDark);
        const marker = L.marker([anchor.latitude, anchor.longitude], {
          icon,
          zIndexOffset: 200,
        });
        marker.on('click', () => {
          const entry = markerInstancesRef.current.get(cluster.key);
          if (!entry) return;
          if (entry.members.length > 1) {
            onSelectMemberClusterRef.current?.(entry.members);
          } else {
            onSelectMemberRef.current(entry.members[0]);
          }
        });
        marker.addTo(layer);
        markerInstancesRef.current.set(cluster.key, {
          marker,
          signature,
          members: cluster.members,
        });
      }
    }

    for (const [id, entry] of markerInstancesRef.current.entries()) {
      if (!activeIds.has(id)) {
        layer.removeLayer(entry.marker);
        markerInstancesRef.current.delete(id);
      }
    }
  }, [members, currentUserId, isDark]);

  // Lingkaran merah pudar 300 m di sekitar warga yang memicu SOS terdekat.
  useEffect(() => {
    const layer = sosRadiusLayerRef.current;
    if (!layer) return;

    const store = sosRadiusRef.current;
    const activeIds = new Set<string>();

    for (const beacon of activeSosBeacons) {
      if (beacon.distanceMeters > communityRadiusMeters) continue;
      activeIds.add(beacon.sosId);

      const existing = store.get(beacon.sosId);
      if (existing) {
        const currentLatLng = existing.getLatLng();
        if (
          currentLatLng.lat !== beacon.latitude ||
          currentLatLng.lng !== beacon.longitude
        ) {
          existing.setLatLng([beacon.latitude, beacon.longitude]);
        }
        if (existing.getRadius() !== communityRadiusMeters) {
          existing.setRadius(communityRadiusMeters);
        }
      } else {
        const circle = L.circle([beacon.latitude, beacon.longitude], {
          radius: communityRadiusMeters,
          color: '#ef4444',
          weight: 1,
          opacity: 0.5,
          fillColor: '#ef4444',
          fillOpacity: 0.15,
          interactive: false,
        }).addTo(layer);
        store.set(beacon.sosId, circle);
      }
    }

    for (const [id, circle] of store.entries()) {
      if (!activeIds.has(id)) {
        layer.removeLayer(circle);
        store.delete(id);
      }
    }
  }, [activeSosBeacons, communityRadiusMeters]);

  useEffect(() => {
    const layer = sosBeaconLayerRef.current;
    if (!layer) return;

    const activeIds = new Set<string>();

    for (const beacon of activeSosBeacons) {
      activeIds.add(beacon.sosId);
      const signature = [
        beacon.medicalCard?.fullName ?? '',
        beacon.medicalCard?.bloodType ?? '',
        isDark ? 'dark' : 'light',
      ].join('|');

      const existing = sosMarkerInstancesRef.current.get(beacon.sosId);
      if (existing) {
        existing.beacon = beacon;
        const currentLatLng = existing.marker.getLatLng();
        if (
          currentLatLng.lat !== beacon.latitude ||
          currentLatLng.lng !== beacon.longitude
        ) {
          existing.marker.setLatLng([beacon.latitude, beacon.longitude]);
        }
        if (existing.signature !== signature) {
          existing.marker.setIcon(buildSosBeaconDivIcon(beacon, isDark));
          existing.signature = signature;
        }
      } else {
        const icon = buildSosBeaconDivIcon(beacon, isDark);
        const marker = L.marker([beacon.latitude, beacon.longitude], {
          icon,
          zIndexOffset: 400,
          title: beacon.medicalCard?.fullName
            ? `SOS Aktif: ${beacon.medicalCard.fullName}`
            : 'SOS Aktif',
        });
        marker.on('click', () => {
          const entry = sosMarkerInstancesRef.current.get(beacon.sosId);
          if (entry) {
            onSelectActiveSosRef.current?.(entry.beacon);
          }
        });
        marker.addTo(layer);
        sosMarkerInstancesRef.current.set(beacon.sosId, {
          marker,
          signature,
          beacon,
        });
      }
    }

    for (const [id, entry] of sosMarkerInstancesRef.current.entries()) {
      if (!activeIds.has(id)) {
        layer.removeLayer(entry.marker);
        sosMarkerInstancesRef.current.delete(id);
      }
    }
  }, [activeSosBeacons, isDark]);

  const darkClass = getMapTileContainerClass(isDark);
  return (
    <div className="relative w-full h-full">
      <div
        ref={containerRef}
        className={`w-full h-full ${darkClass}`.trim()}
      />
      {edgeIndicators.map(({ member, leftPct, topPct, side }) => {
        const displayName = formatMemberDisplayName(member, currentUserId);
        const initial = (displayName[0] || '?').toUpperCase();
        return (
          <button
            key={member.userId}
            type="button"
            className={`bw-edge-member-chip ${
              member.isEmergency ? 'bw-edge-emergency' : ''
            }`}
            style={{ left: `${leftPct}%`, top: `${topPct}%` }}
            onClick={() => {
              const map = mapRef.current;
              if (!map) return;
              map.flyTo(
                [member.latitude, member.longitude],
                Math.max(map.getZoom(), 16),
                { duration: 0.9 },
              );
              onSelectMemberRef.current(member);
            }}
            aria-label={`Anggota di luar peta: ${displayName}. Ketuk untuk memusatkan peta.`}
          >
            <span
              aria-hidden="true"
              className="w-6 h-6 rounded-full text-white flex items-center justify-center text-[11px] font-extrabold shrink-0"
              style={{ background: member.avatarColorHex || '#0F172A' }}
            >
              {initial}
            </span>
            <span className="bw-edge-label">{displayName}</span>
            {side === 'top' && (
              <ChevronUp className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            {side === 'bottom' && (
              <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            {side === 'left' && (
              <ChevronLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            {side === 'right' && (
              <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
          </button>
        );
      })}
    </div>
  );
});
