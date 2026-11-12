import { useEffect, useRef, useState } from 'react';
import { findUniqueStateForDistrict, searchDistricts, type DistrictEntry } from '../../lib/districts';

interface DistrictAutocompleteProps {
  value: string;
  onChange: (district: string) => void;
  onSelectEntry: (entry: DistrictEntry) => void;
  onClearDistrict: () => void;
  error?: string;
}

export function DistrictAutocomplete({
  value,
  onChange,
  onSelectEntry,
  onClearDistrict,
  error
}: DistrictAutocompleteProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const suggestions = searchDistricts(value, 10);

  useEffect(() => {
    setActiveIndex(0);
  }, [value]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const pickSuggestion = (entry: DistrictEntry) => {
    onSelectEntry(entry);
    setOpen(false);
  };

  const handleInputChange = (nextValue: string) => {
    onChange(nextValue);
    setOpen(nextValue.trim().length > 0);

    if (nextValue.trim().length === 0) {
      onClearDistrict();
      return;
    }

    const uniqueState = findUniqueStateForDistrict(nextValue);
    if (uniqueState) {
      onSelectEntry({ district: nextValue.trim(), state: uniqueState });
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open || suggestions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + suggestions.length) % suggestions.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const chosen = suggestions[activeIndex];
      if (chosen) {
        pickSuggestion(chosen);
      }
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      setOpen(false);
    }
  };

  return (
    <div ref={wrapperRef} className="relative">
      <input
        type="text"
        value={value}
        onChange={(e) => handleInputChange(e.target.value)}
        onFocus={() => {
          if (value.trim().length > 0) setOpen(true);
        }}
        onKeyDown={handleKeyDown}
        placeholder="Type district (e.g. Madhubani)"
        autoComplete="off"
        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
      />
      {error && <p className="mt-1 text-xs text-rose-600">{error}</p>}

      {open && suggestions.length > 0 && (
        <ul
          role="listbox"
          className="absolute right-0 left-0 z-50 mt-1 max-h-56 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg"
        >
          {suggestions.map((item, idx) => (
            <li key={`${item.district}-${item.state}`}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  pickSuggestion(item);
                }}
                onMouseEnter={() => setActiveIndex(idx)}
                className={`flex w-full items-center justify-between px-3.5 py-2 text-left text-sm ${
                  idx === activeIndex ? 'bg-indigo-50 text-indigo-700' : 'text-slate-800 hover:bg-slate-50'
                }`}
              >
                <span className="font-medium">{item.district}</span>
                <span className="text-xs text-slate-500">{item.state}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

