import React, { useEffect, useMemo } from 'react';
import { MapContainer, TileLayer, Circle, CircleMarker, Marker, Tooltip, AttributionControl, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { km, type DemandData } from '../../lib/demandSample';

// Same OSM tile source the rates step already uses. To restyle (e.g. a paid vector style), change this one URL.
const TILES = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

const originIcon = L.divIcon({
  className: '',
  html: '<span class="fc-pulse"><i></i><b></b></span>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

/** Keeps the pickup circle in view, clear of the floating panels (left) and the control bar (bottom). */
const Fit: React.FC<{ lat: number; lng: number; radiusKm: number; padLeft: number; padBottom: number }> = ({ lat, lng, radiusKm, padLeft, padBottom }) => {
  const map = useMap();
  useEffect(() => { map.invalidateSize(); }, [map]);
  useEffect(() => {
    const half = Math.max(radiusKm * 1.35, 35) * 1000; // never zoom tighter than ~35 km so neighbouring cities stay visible
    map.fitBounds(L.latLng(lat, lng).toBounds(half * 2), {
      paddingTopLeft: [padLeft, 16], paddingBottomRight: [16, padBottom], animate: true, duration: 0.35, maxZoom: 11,
    });
  }, [map, lat, lng, radiusKm, padLeft, padBottom]);
  return null;
};

interface Props { data: DemandData; radiusKm: number; accent: string; padLeft: number; padBottom: number; className?: string }

const DemandMap: React.FC<Props> = ({ data, radiusKm, accent, padLeft, padBottom, className }) => {
  const dots = useMemo(() => data.cells.map(c => ({
    key: `${c.lat}${c.lng}`, city: c.city, shippers: c.shippers, pos: [c.lat, c.lng] as [number, number],
    r: 3.5 + Math.sqrt(c.shippers) * 1.7,
    inReach: km(data.origin.lat, data.origin.lng, c.lat, c.lng) <= radiusKm,
  })), [data, radiusKm]);
  const o = data.origin;
  return (
    <MapContainer
      center={[o.lat, o.lng]} zoom={8} zoomSnap={0.1} className={`fc-demand-map ${className ?? ''}`}
      zoomControl={false} attributionControl={false} dragging={false} scrollWheelZoom={false} doubleClickZoom={false}
      touchZoom={false} boxZoom={false} keyboard={false}
    >
      <TileLayer url={TILES} attribution="&copy; OpenStreetMap contributors" />
      <AttributionControl position="topright" prefix={false} />
      <Fit lat={o.lat} lng={o.lng} radiusKm={radiusKm} padLeft={padLeft} padBottom={padBottom} />
      <Circle center={[o.lat, o.lng]} radius={radiusKm * 1000} pathOptions={{ color: accent, weight: 2, dashArray: '7 7', fillColor: accent, fillOpacity: 0.1 }} />
      {dots.map(d => (
        <CircleMarker key={d.key} center={d.pos} radius={d.r}
          pathOptions={d.inReach
            ? { color: '#fff', weight: 1.5, fillColor: accent, fillOpacity: 0.85 }
            : { color: '#fff', weight: 1, fillColor: '#64748b', fillOpacity: 0.4 }}>
          {d.inReach && <Tooltip direction="top" offset={[0, -4]}>{d.city} · {d.shippers} shipper{d.shippers === 1 ? '' : 's'}</Tooltip>}
        </CircleMarker>
      ))}
      <Marker position={[o.lat, o.lng]} icon={originIcon} interactive={false}>
        <Tooltip permanent direction="right" offset={[12, 0]} className="fc-city-tip">{o.city}</Tooltip>
      </Marker>
    </MapContainer>
  );
};

export default DemandMap;
