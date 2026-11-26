import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { LocationHistoryPoint } from '../models/locationHistoryPoint';
import { isMemberLowBattery, type MemberLocation } from '../models/memberLocation';

interface CircleLeafletMapProps {
  centerLat: number;
  centerLng: number;
  zoom?: number;
  flyToTarget?: { lat: number; lng: number; zoom: number; nonce: number } | null;
  members: MemberLocation[];
  historyMember: MemberLocation | null;
  historyPoints: LocationHistoryPoint[];
  onSelectMember: (member: MemberLocation) => void;
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function CircleLeafletMap({
  centerLat,
  centerLng,
  zoom = 15.5,
  flyToTarget,
  members,
  historyMember,
  historyPoints,
  onSelectMember,
}: CircleLeafletMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const memberLayerRef = useRef<L.LayerGroup | null>(null);
  const historyLayerRef = useRef<L.LayerGroup | null>(null);
  const onSelectMemberRef = useRef(onSelectMember);
  onSelectMemberRef.current = onSelectMember;
  const initialCenterRef = useRef({ lat: centerLat, lng: centerLng, zoom });

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const { lat, lng, zoom: initialZoom } = initialCenterRef.current;
    const map = L.map(containerRef.current, {
      center: [lat, lng],
      zoom: initialZoom,
      zoomControl: false,
      attributionControl: true,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    historyLayerRef.current = L.layerGroup().addTo(map);
    memberLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      memberLayerRef.current = null;
      historyLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current || !flyToTarget) return;
    mapRef.current.setView([flyToTarget.lat, flyToTarget.lng], flyToTarget.zoom, {
      animate: true,
    });
  }, [flyToTarget]);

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
        color: '#2563EB',
        weight: 4,
        opacity: 0.9,
      }).addTo(layer);
    }

    for (const pt of latLngs) {
      L.circleMarker(pt, {
        radius: 5,
        fillColor: '#2563EB',
        color: '#FFFFFF',
        weight: 1.5,
        fillOpacity: 1,
      }).addTo(layer);
    }
  }, [historyMember, historyPoints]);

  useEffect(() => {
    const layer = memberLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    for (const m of members) {
      const lowBat = isMemberLowBattery(m);
      const ringColor = m.isEmergency
        ? '#DC2626'
        : lowBat
          ? '#D97706'
          : '#0F172A';
      const ringBg = m.isEmergency
        ? '#DC2626'
        : lowBat
          ? '#D97706'
          : '#FFFFFF';
      const firstName = escapeHtml(m.name.trim().split(/\s+/)[0] || 'Anggota');
      const initial = escapeHtml((m.name.trim()[0] || '?').toUpperCase());
      const badgeBorder = lowBat ? '#D97706' : '#E2E8F0';
      const badgeText = lowBat ? '#B45309' : '#0F172A';

      const avatarInner = m.avatarPath
        ? `<img src="${escapeHtml(m.avatarPath)}" alt="${firstName}" style="width:36px;height:36px;border-radius:9999px;object-fit:cover;display:block;" />`
        : `<div style="width:36px;height:36px;border-radius:9999px;background:${escapeHtml(m.avatarColorHex || '#0F172A')};color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:13px;">${initial}</div>`;

      const pulseClass = m.isEmergency ? 'animate-pulse' : '';

      const html = `
        <div class="flex flex-col items-center cursor-pointer select-none ${pulseClass}" style="width:110px;">
          <div style="padding:2px;border-radius:9999px;background:${ringBg};border:2px solid ${ringColor};box-shadow:0 2px 6px rgba(15,23,42,0.2);">
            ${avatarInner}
          </div>
          <div style="margin-top:2px;padding:2px 6px;border-radius:6px;background:#fff;border:1px solid ${badgeBorder};font-size:10px;font-weight:700;color:${badgeText};white-space:nowrap;max-width:108px;overflow:hidden;text-overflow:ellipsis;box-shadow:0 1px 3px rgba(15,23,42,0.12);">
            ${firstName} · ${m.batteryLevel}%
          </div>
        </div>
      `;

      const icon = L.divIcon({
        html,
        className: 'bw-member-marker-wrapper',
        iconSize: [110, 72],
        iconAnchor: [55, 36],
      });

      const marker = L.marker([m.latitude, m.longitude], { icon });
      marker.on('click', () => {
        onSelectMemberRef.current(m);
      });
      marker.addTo(layer);
    }
  }, [members]);

  return <div ref={containerRef} className="w-full h-full" />;
}
