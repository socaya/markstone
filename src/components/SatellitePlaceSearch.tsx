import React, { useEffect, useRef, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { Loader2, MapPin, Navigation, Search, X } from 'lucide-react';

interface SatellitePlaceSearchProps {
  onSelectLocation: (loc: {
    lat: number;
    lng: number;
    label?: string;
    zoom?: number;
  }) => void;
  onLocateMe: () => void;
  onZoomCloseUp: () => void;
}

function parseLatLngQuery(input: string): { lat: number; lng: number } | null {
  const m = input
    .trim()
    .match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

/**
 * Modern Places API (New) location finder + direct Lat/Lon jump bar
 * for flying high-resolution satellite imagery over any area where plots are visible.
 * Uses AutocompleteSuggestion + AutocompleteSessionToken + Place.fetchFields (zero legacy APIs).
 */
export const SatellitePlaceSearch: React.FC<SatellitePlaceSearchProps> = ({
  onSelectLocation,
  onLocateMe,
  onZoomCloseUp,
}) => {
  const placesLib = useMapsLibrary('places');

  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);

  const trimmed = query.trim();
  const parsedCoords = parseLatLngQuery(trimmed);

  useEffect(() => {
    if (!placesLib || trimmed.length < 2 || parsedCoords) {
      lastFetchedKeyRef.current = null;
      setSuggestions((prev) => (prev.length > 0 ? [] : prev));
      setIsLoading(false);
      setSearchError(null);
      return;
    }

    if (lastFetchedKeyRef.current === trimmed) return;

    let cancelled = false;
    let completed = false;

    const timerId = window.setTimeout(() => {
      if (cancelled) return;
      lastFetchedKeyRef.current = trimmed;

      const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }

      setIsLoading(true);
      setSearchError(null);

      AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        sessionToken: sessionTokenRef.current,
      })
        .then((res) => {
          if (cancelled) return;
          completed = true;
          setSuggestions(res.suggestions ?? []);
          setOpen(true);
          setIsLoading(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          completed = true;
          setSuggestions([]);
          setIsLoading(false);
          const msg = err instanceof Error ? err.message : String(err);
          if (
            msg.includes('RESOURCE_EXHAUSTED') ||
            msg.includes('OVER_QUERY_LIMIT') ||
            msg.includes('429')
          ) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          setSearchError('Place search unavailable — you can still jump using lat, lon coordinates.');
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      if (!completed) {
        if (lastFetchedKeyRef.current === trimmed) {
          lastFetchedKeyRef.current = null;
        }
        setIsLoading(false);
      }
    };
  }, [placesLib, trimmed, parsedCoords]);

  const handleSelectSuggestion = async (
    suggestion: google.maps.places.AutocompleteSuggestion
  ) => {
    const prediction = suggestion.placePrediction;
    if (!prediction) return;
    const label = prediction.text?.text ?? trimmed;
    setOpen(false);
    setQuery(label);
    setSuggestions([]);
    setIsLoading(true);
    try {
      const place = prediction.toPlace();
      await place.fetchFields({
        fields: ['location', 'formattedAddress', 'displayName'],
      });
      // Reset session token after Place Details completes per GMP billing best practice
      sessionTokenRef.current = null;
      lastFetchedKeyRef.current = label;
      const loc = place.location;
      if (loc) {
        onSelectLocation({
          lat: loc.lat(),
          lng: loc.lng(),
          label: place.formattedAddress || place.displayName || label,
          zoom: 19,
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (
        msg.includes('RESOURCE_EXHAUSTED') ||
        msg.includes('OVER_QUERY_LIMIT') ||
        msg.includes('429')
      ) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      setSearchError('Could not load coordinates for that place.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (parsedCoords) {
      setOpen(false);
      setSearchError(null);
      onSelectLocation({
        lat: parsedCoords.lat,
        lng: parsedCoords.lng,
        label: `${parsedCoords.lat.toFixed(5)}, ${parsedCoords.lng.toFixed(5)}`,
        zoom: 19,
      });
      return;
    }
    if (suggestions.length > 0) {
      void handleSelectSuggestion(suggestions[0]);
    }
  };

  return (
    <div className="relative flex flex-wrap items-center gap-1.5 w-full">
      <form onSubmit={handleSubmit} className="relative flex-1 min-w-[220px] flex items-center">
        <Search className="w-3.5 h-3.5 text-ms-muted absolute left-2.5 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => {
            if (suggestions.length > 0) setOpen(true);
          }}
          placeholder="Search place, road, or lat, lon (e.g. Ntinda, Kampala or 0.3456, 32.5825)"
          aria-label="Search satellite location or coordinates"
          className="w-full h-8 pl-8 pr-16 bg-ms-surface text-[11.5px] text-ms-ink placeholder:text-ms-muted focus:outline-none focus:ring-1 focus:ring-ms-brand"
        />
        {isLoading && (
          <Loader2 className="w-3.5 h-3.5 text-ms-link animate-spin absolute right-12" />
        )}
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setSuggestions([]);
              setSearchError(null);
              setOpen(false);
              lastFetchedKeyRef.current = null;
            }}
            aria-label="Clear search"
            className="absolute right-9 p-0.5 text-ms-muted hover:text-ms-ink"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="submit"
          className="absolute right-1 px-2 h-6 bg-ms-brand text-ms-brand-fg font-semibold text-[11px] font-medium hover:bg-ms-brand-hover"
        >
          Go
        </button>

        {open && suggestions.length > 0 && (
          <div className="absolute left-0 right-0 top-9 z-40 bg-ms-surface shadow-md max-h-56 overflow-y-auto divide-y divide-ms-surface-secondary">
            {suggestions.slice(0, 5).map((s, idx) => {
              const mainText = s.placePrediction?.mainText?.text ?? s.placePrediction?.text?.text ?? '';
              const secondaryText = s.placePrediction?.secondaryText?.text ?? '';
              return (
                <button
                  key={s.placePrediction?.placeId ?? idx}
                  type="button"
                  onClick={() => void handleSelectSuggestion(s)}
                  className="w-full text-left px-3 py-2 text-[11.5px] hover:bg-ms-surface-hover flex items-start gap-2"
                >
                  <MapPin className="w-3.5 h-3.5 text-ms-link shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="font-medium text-ms-ink truncate">{mainText}</div>
                    {secondaryText && (
                      <div className="text-[10.5px] text-ms-secondary truncate">
                        {secondaryText}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </form>

      <button
        type="button"
        onClick={onLocateMe}
        title="Center satellite view on my current GPS location"
        className="inline-flex items-center gap-1 px-2.5 h-8 bg-ms-surface text-ms-ink hover:bg-ms-surface-hover text-[11.5px] font-medium whitespace-nowrap shrink-0"
      >
        <Navigation className="w-3.5 h-3.5 text-ms-info" />
        My Location
      </button>

      <button
        type="button"
        onClick={onZoomCloseUp}
        title="Zoom in to close-up satellite view (level 19) so fences and plot boundaries are clearly visible"
        className="inline-flex items-center gap-1 px-2.5 h-8 bg-ms-surface text-ms-ink hover:bg-ms-surface-hover text-[11.5px] font-medium whitespace-nowrap shrink-0"
      >
        Close-Up Zoom (19×)
      </button>

      {searchError && (
        <div className="w-full text-[11px] text-ms-warning">{searchError}</div>
      )}
    </div>
  );
};
