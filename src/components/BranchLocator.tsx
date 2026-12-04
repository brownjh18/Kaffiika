import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Phone,
  Search,
  UserCheck,
  MessageCircle,
  CheckCircle2,
  Building2,
  Navigation,
  MapPin,
} from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { BRANCHES, Branch } from '../data/kaffiikaData';

interface BranchLocatorProps {
  branches: Branch[];
  selectedBranchId: string;
  onSelectBranch: (branchId: string) => void;
}

const REGIONS: ('All' | Branch['region'])[] = [
  'All',
  'Kampala Metro',
  'Wakiso & Central',
  'Mukono & Eastern',
  'Masaka & Western',
];

const FALLBACK_CENTER: [number, number] = [0.3476, 32.5825];

export const BranchLocator: React.FC<BranchLocatorProps> = ({
  branches,
  selectedBranchId,
  onSelectBranch,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeRegion, setActiveRegion] = useState<'All' | Branch['region']>('All');
  const [focusedBranchId, setFocusedBranchId] = useState<string>(
    selectedBranchId || 'hq-kampala'
  );

  useEffect(() => {
    if (selectedBranchId) setFocusedBranchId(selectedBranchId);
  }, [selectedBranchId]);

  const mapRef = useRef<HTMLDivElement | null>(null);
  const mapInstance = useRef<L.Map | null>(null);
  const markersLayer = useRef<L.LayerGroup | null>(null);
  const didInitialFit = useRef(false);
  const skipNextFly = useRef(true);

  const filteredBranches = useMemo(() => {
    return branches.filter((b) => {
      const matchesRegion = activeRegion === 'All' || b.region === activeRegion;
      const q = searchQuery.trim().toLowerCase();
      if (!q) return matchesRegion;
      const matchesSearch =
        b.name.toLowerCase().includes(q) ||
        b.manager.toLowerCase().includes(q) ||
        b.districtOrArea.toLowerCase().includes(q) ||
        b.phones.some((p) => p.toLowerCase().includes(q));
      return matchesRegion && matchesSearch;
    });
  }, [branches, activeRegion, searchQuery]);

  const branchCoords = useMemo(() => {
    const m = new Map(BRANCHES.map((b) => [b.id, b]));
    return m;
  }, []);

  const branchesKey = useMemo(
    () =>
      branches
        .map((b) => {
          const f = branchCoords.get(b.id);
          const lat = typeof b.lat === 'number' ? b.lat : f?.lat;
          const lng = typeof b.lng === 'number' ? b.lng : f?.lng;
          return `${b.id}:${lat ?? ''}:${lng ?? ''}:${b.isHeadquarters ? 1 : 0}`;
        })
        .join('|'),
    [branches, branchCoords]
  );

  const focusedBranch =
    branches.find((b) => b.id === focusedBranchId) || branches[0];

  const cleanPhoneForWhatsApp = (phone: string) => {
    const digits = phone.replace(/\D/g, '');
    if (digits.startsWith('0')) return '256' + digits.slice(1);
    return digits;
  };

  useEffect(() => {
    if (!mapRef.current || mapInstance.current) return;
    const map = L.map(mapRef.current, { zoomControl: true, scrollWheelZoom: true }).setView(FALLBACK_CENTER, 7);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);
    markersLayer.current = L.layerGroup().addTo(map);
    mapInstance.current = map;

    const invalidate = () => map.invalidateSize();
    const t1 = setTimeout(invalidate, 0);
    const t2 = setTimeout(invalidate, 250);
    const t3 = setTimeout(invalidate, 750);
    window.addEventListener('resize', invalidate);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && mapRef.current) {
      ro = new ResizeObserver(() => invalidate());
      ro.observe(mapRef.current);
    }

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      window.removeEventListener('resize', invalidate);
      ro?.disconnect();
      map.remove();
      mapInstance.current = null;
      markersLayer.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapInstance.current;
    const layer = markersLayer.current;
    if (!map || !layer) return;
    layer.clearLayers();
    const bounds: [number, number][] = [];
    branches.forEach((branch) => {
      const fallback = branchCoords.get(branch.id);
      const lat = typeof branch.lat === 'number' ? branch.lat : fallback?.lat;
      const lng = typeof branch.lng === 'number' ? branch.lng : fallback?.lng;
      if (typeof lat !== 'number' || typeof lng !== 'number') return;
      bounds.push([lat, lng]);
      const isFocused = branch.id === focusedBranchId;
      const isSelectedPickup = branch.id === selectedBranchId;
      const color = isFocused ? '#F59E0B' : isSelectedPickup ? '#0EA5E9' : '#065AA7';
      const radius = isFocused ? 11 : isSelectedPickup ? 10 : branch.isHeadquarters ? 8 : 7;

      if (isFocused || isSelectedPickup) {
        L.circleMarker([lat, lng], {
          radius: radius + 6,
          color: isFocused ? '#F59E0B' : '#0EA5E9',
          weight: 2,
          fillColor: isFocused ? '#F59E0B' : '#0EA5E9',
          fillOpacity: 0.18,
          interactive: false,
        }).addTo(layer);
      }

      const marker = L.circleMarker([lat, lng], {
        radius,
        color: '#FFFFFF',
        weight: 3,
        fillColor: color,
        fillOpacity: 1,
        bubblingMouseEvents: false,
      });
      marker.on('click', () => {
        skipNextFly.current = false;
        setFocusedBranchId(branch.id);
      });
      marker.bindTooltip(branch.name, { direction: 'top', offset: [0, -8] });
      marker.addTo(layer);
      if (isFocused || isSelectedPickup) marker.bringToFront();
    });

    if (bounds.length && !didInitialFit.current) {
      map.fitBounds(bounds, { padding: [30, 30], maxZoom: 10 });
      didInitialFit.current = true;
    }
  }, [branchesKey, focusedBranchId, selectedBranchId]);

  useEffect(() => {
    const map = mapInstance.current;
    const fallback = focusedBranch ? branchCoords.get(focusedBranch.id) : undefined;
    const lat = typeof focusedBranch?.lat === 'number' ? focusedBranch.lat : fallback?.lat;
    const lng = typeof focusedBranch?.lng === 'number' ? focusedBranch.lng : fallback?.lng;
    if (!map || typeof lat !== 'number' || typeof lng !== 'number') return;
    if (skipNextFly.current) {
      skipNextFly.current = false;
      return;
    }
    map.invalidateSize();
    map.setView([lat, lng], 15, { animate: false });
  }, [focusedBranchId, focusedBranch?.lat, focusedBranch?.lng, branchCoords]);

  return (
    <section className="py-12 bg-[#F4F7FB] relative">
      <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-white p-4 rounded-2xl border border-sky-200 mb-8 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 shadow-2xs">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search town, branch (e.g. Jinja, Masaka, Kajjansi) or manager..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm text-[#0A1E3C] placeholder:text-slate-400 focus:outline-none focus:border-[#065AA7]"
            />
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1 md:pb-0">
            {REGIONS.map((region) => {
              const count =
                region === 'All'
                  ? branches.length
                  : branches.filter((b) => b.region === region).length;
              const isActive = activeRegion === region;
              return (
                <button
                  key={region}
                  type="button"
                  onClick={() => setActiveRegion(region)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 ${
                    isActive
                      ? 'bg-[#065AA7] text-white shadow-xs'
                      : 'bg-[#F4F7FB] text-[#0A1E3C] border border-sky-200 hover:border-[#065AA7]'
                  }`}
                >
                  <span>{region}</span>
                  <span
                    className={`font-mono-tech text-[10px] px-1.5 py-0.2 rounded-full ${
                      isActive ? 'bg-white/20 text-white' : 'bg-white text-[#065AA7]'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 bg-[#061A36] text-white rounded-2xl p-6 border border-sky-400/20 shadow-xl lg:sticky lg:top-24">
            <div className="flex items-center justify-between mb-4">
              <div>
                <span className="text-[11px] font-mono-tech uppercase tracking-wider text-[#F59E0B] font-bold">
                  UGANDA BRANCH MAP
                </span>
                <h3 className="text-lg font-bold text-white">
                  Interactive Branch Map ({branches.length} Branches)
                </h3>
              </div>
              <span className="text-xs font-mono-tech bg-white/10 px-2.5 py-1 rounded-md text-sky-200 inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" /> Live Map
              </span>
            </div>

            <div className="relative w-full aspect-[4/3] rounded-xl overflow-hidden border border-sky-400/20 mb-5 bg-[#041226]">
              <div ref={mapRef} className="absolute inset-0" />
            </div>

            <div className="bg-white/10 backdrop-blur-md rounded-xl p-4 border border-white/15">
              <div className="flex items-start justify-between gap-2 mb-2">
                <div>
                  <span className="text-[10px] font-mono-tech uppercase tracking-wider px-2 py-0.5 rounded bg-[#065AA7] text-white font-bold border border-sky-400/30">
                    {focusedBranch.region}
                  </span>
                  <h4 className="text-lg font-bold text-white mt-1.5">
                    {focusedBranch.name}
                  </h4>
                  <p className="text-xs text-sky-200">{focusedBranch.districtOrArea}</p>
                </div>
                {selectedBranchId === focusedBranch.id && (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-sky-200 bg-[#065AA7] border border-sky-400/40 px-2.5 py-1 rounded-lg">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    My Branch
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 text-xs text-sky-100 mt-3 pt-3 border-t border-white/10">
                <UserCheck className="w-4 h-4 text-[#F59E0B] shrink-0" />
                <span>
                  Branch Contact:{' '}
                  <strong className="text-white">{focusedBranch.manager}</strong>
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 mt-4">
                <a
                  href={`tel:${focusedBranch.phones[0].replace(/\s+/g, '')}`}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg bg-white text-[#0A1E3C] font-mono-tech text-xs font-bold hover:bg-sky-50 transition-all"
                >
                  <Phone className="w-3.5 h-3.5 text-[#065AA7]" />
                  {focusedBranch.phones[0]}
                </a>
                <button
                  type="button"
                  onClick={() => onSelectBranch(focusedBranch.id)}
                  className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    selectedBranchId === focusedBranch.id
                      ? 'bg-[#0284C7] text-white'
                      : 'bg-[#F59E0B] hover:bg-[#D97706] text-[#061A36]'
                  }`}
                >
                  <Navigation className="w-3.5 h-3.5" />
                  {selectedBranchId === focusedBranch.id
                    ? 'Selected for Order'
                    : 'Set as Pickup Branch'}
                </button>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="flex items-center justify-between mb-4 text-xs text-slate-600">
              <span>
                Showing <strong className="text-[#0A1E3C]">{filteredBranches.length}</strong>{' '}
                official Kaffiika Animal Feeds locations
              </span>
              <span>Click any branch card to view on map or call directly</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {filteredBranches.map((branch) => {
                const isSelected = branch.id === selectedBranchId;
                const isFocused = branch.id === focusedBranch.id;

                return (
                  <div
                    key={branch.id}
                    onClick={() => {
                      skipNextFly.current = false;
                      setFocusedBranchId(branch.id);
                    }}
                    className={`p-4 rounded-xl border transition-all cursor-pointer flex flex-col justify-between ${
                      isFocused
                        ? 'bg-white border-[#065AA7] ring-2 ring-[#065AA7]/20 shadow-md'
                        : 'bg-white border-sky-200/80 hover:border-[#065AA7]'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <span
                          className={`text-[10px] font-mono-tech font-bold uppercase px-2 py-0.5 rounded ${
                            branch.isHeadquarters
                              ? 'bg-[#F59E0B] text-[#061A36]'
                              : 'bg-[#E6EFF8] text-[#065AA7]'
                          }`}
                        >
                          {branch.isHeadquarters ? 'HEAD OFFICE' : branch.region}
                        </span>
                        {isSelected && (
                          <span className="text-[11px] font-bold text-[#065AA7] flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Active Branch
                          </span>
                        )}
                      </div>

                      <h4 className="font-bold text-base text-[#0A1E3C] flex items-center gap-1.5">
                        <Building2 className="w-4 h-4 text-[#065AA7] shrink-0" />
                        {branch.name}
                      </h4>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {branch.districtOrArea}
                      </p>

                      <div className="mt-3 pt-2.5 border-t border-sky-100 flex items-center gap-2 text-xs text-[#0A1E3C]">
                        <UserCheck className="w-3.5 h-3.5 text-[#065AA7] shrink-0" />
                        <span className="truncate">
                          Manager: <strong>{branch.manager}</strong>
                        </span>
                      </div>

                      <div className="mt-1.5 space-y-1">
                        {branch.phones.map((phone, i) => (
                          <div
                            key={i}
                            className="font-mono-tech text-xs font-semibold text-[#065AA7] flex items-center gap-1.5"
                          >
                            <Phone className="w-3 h-3 shrink-0" />
                            <span>{phone}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-sky-100 flex items-center gap-2">
                      <a
                        href={`tel:${branch.phones[0].replace(/\s+/g, '')}`}
                        onClick={(e) => e.stopPropagation()}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg bg-[#E6EFF8] hover:bg-[#065AA7] hover:text-white text-[#0A1E3C] text-xs font-bold transition-colors"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        Call
                      </a>
                      <a
                        href={`https://wa.me/${cleanPhoneForWhatsApp(
                          branch.phones[0]
                        )}?text=${encodeURIComponent(
                          `Hello ${branch.manager} (${branch.name}), I would like to inquire about Kaffiika Animal Feeds stock and prices.`
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg bg-sky-50 hover:bg-[#0284C7] hover:text-white text-[#065AA7] border border-sky-200 text-xs font-bold transition-colors"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        WhatsApp
                      </a>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectBranch(branch.id);
                        }}
                        className={`py-2 px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[#065AA7] text-white'
                            : 'bg-white border border-sky-200 text-[#0A1E3C] hover:border-[#065AA7]'
                        }`}
                      >
                        {isSelected ? 'Selected' : 'Select'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
