import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Form } from 'react-bootstrap';
import { Check, ChevronDown, PenLine, Plus, Search, X } from 'lucide-react';
import { biharCollegeGroups, biharEngineeringColleges, OTHER_COLLEGE } from '../../content/colleges';

/**
 * Searchable college selector with category grouping and manual "Other" entry.
 * Preserves combobox input semantics so automated tests and keyboard users
 * can select or filter colleges without relying on cramped native <select> menus.
 */
const CollegeSelect = ({
  id,
  otherInputId,
  ariaLabel = 'College / University Name *',
  value = '',
  isOther = false,
  required = true,
  inputClassName = '',
  placeholder = 'Search or select your college...',
  otherLabel = 'Enter Your College / University Name *',
  otherPlaceholder = 'e.g. Birsa Institute of Technology, Sindri',
  onSelectCollege,
  onSelectOther,
  onCustomChange,
}) => {
  const rootRef = useRef(null);
  const searchInputRef = useRef(null);
  const otherInputRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [dropUp, setDropUp] = useState(false);
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open || typeof window === 'undefined' || !rootRef.current) {
      setDropUp(false);
      return;
    }
    const updatePlacement = () => {
      if (!rootRef.current) return;
      const rect = rootRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      setDropUp(spaceBelow < 260 && spaceAbove > spaceBelow + 40);
    };
    updatePlacement();
    window.addEventListener('resize', updatePlacement, { passive: true });
    window.addEventListener('scroll', updatePlacement, { passive: true });
    return () => {
      window.removeEventListener('resize', updatePlacement);
      window.removeEventListener('scroll', updatePlacement);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const handleOutside = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside, { passive: true });
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [open]);

  const trimmedQuery = query.trim();
  const normalizedQuery = trimmedQuery.toLowerCase();

  const filteredGroups = useMemo(() => {
    if (!normalizedQuery) return biharCollegeGroups;
    const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
    return biharCollegeGroups
      .map((group) => ({
        ...group,
        items: group.items.filter((name) => {
          const hay = `${name} ${group.label}`.toLowerCase();
          return tokens.every((t) => hay.includes(t));
        }),
      }))
      .filter((group) => group.items.length > 0);
  }, [normalizedQuery]);

  const hasExactMatch = useMemo(() => {
    if (!normalizedQuery) return false;
    return biharEngineeringColleges.some((name) => name.toLowerCase() === normalizedQuery);
  }, [normalizedQuery]);

  const handleChooseCollege = (collegeName) => {
    setOpen(false);
    setQuery('');
    onSelectCollege?.(collegeName);
  };

  const handleChooseOther = (prefill = '') => {
    setOpen(false);
    setQuery('');
    onSelectOther?.(prefill);
    window.setTimeout(() => {
      otherInputRef.current?.focus();
    }, 30);
  };

  const handleInputChange = (e) => {
    const next = e.target.value;
    const nextTrimmed = next.trim();
    if (nextTrimmed === OTHER_COLLEGE) {
      handleChooseOther('');
      return;
    }
    const exact = biharEngineeringColleges.find(
      (name) => name.toLowerCase() === nextTrimmed.toLowerCase(),
    );
    if (exact && !open) {
      handleChooseCollege(exact);
      return;
    }
    if (!open) setOpen(true);
    setQuery(next);
  };

  const handleInputKeyDown = (e) => {
    if (e.key === 'Escape') {
      setOpen(false);
      setQuery('');
      searchInputRef.current?.blur();
      return;
    }
    if (e.key === 'Enter' && open) {
      e.preventDefault();
      const firstGroup = filteredGroups[0];
      if (firstGroup && firstGroup.items.length > 0) {
        handleChooseCollege(firstGroup.items[0]);
      } else if (trimmedQuery.length >= 2) {
        handleChooseOther(trimmedQuery);
      } else {
        handleChooseOther('');
      }
    }
  };

  const displayValue = open
    ? query
    : isOther
      ? 'Other (enter manually)'
      : value || '';

  return (
    <div className={`college-select-root ${open ? 'is-open' : ''}`} ref={rootRef}>
      <div className={`college-select-control ${open ? 'is-open' : ''}`}>
        <Search size={15} className="college-select-icon-left" aria-hidden="true" />
        <input
          ref={searchInputRef}
          id={id}
          type="text"
          role="combobox"
          aria-label={ariaLabel}
          aria-expanded={open}
          aria-controls={`${id}-listbox`}
          aria-autocomplete="list"
          autoComplete="off"
          required={required && !isOther && !value}
          className={`dark-input college-select-input${inputClassName ? ` ${inputClassName}` : ''}`}
          placeholder={open ? 'Type name, city, NIT, IIIT, GEC...' : placeholder}
          value={displayValue}
          onFocus={() => {
            setOpen(true);
            setQuery('');
          }}
          onClick={() => {
            if (!open) {
              setOpen(true);
              setQuery('');
            }
          }}
          onChange={handleInputChange}
          onKeyDown={handleInputKeyDown}
        />
        {open && query ? (
          <button
            type="button"
            className="college-select-icon-btn"
            aria-label="Clear search"
            onClick={() => {
              setQuery('');
              searchInputRef.current?.focus();
            }}
          >
            <X size={15} aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            className="college-select-icon-btn"
            aria-label={open ? 'Close college list' : 'Open college list'}
            tabIndex={-1}
            onClick={() => {
              if (open) {
                setOpen(false);
                setQuery('');
              } else {
                setOpen(true);
                setQuery('');
                searchInputRef.current?.focus();
              }
            }}
          >
            <ChevronDown size={16} className={open ? 'is-rotated' : ''} aria-hidden="true" />
          </button>
        )}
      </div>

      {open && (
        <div id={`${id}-listbox`} role="listbox" className={`college-select-menu${dropUp ? ' is-dropup' : ''}`}>
          <div className="college-select-scroll">
            {filteredGroups.length > 0 ? (
              filteredGroups.map((group) => (
                <div key={group.label} className="college-select-group">
                  <div className="college-select-group-label">{group.label}</div>
                  {group.items.map((name) => {
                    const selected = !isOther && value === name;
                    return (
                      <button
                        key={name}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        className={`college-select-option ${selected ? 'is-selected' : ''}`}
                        onClick={() => handleChooseCollege(name)}
                      >
                        <span className="college-select-option-text">{name}</span>
                        {selected && <Check size={15} className="flex-shrink-0 text-purple" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              ))
            ) : (
              <div className="college-select-empty">
                No matching college found in Bihar list.
              </div>
            )}

            {trimmedQuery.length >= 2 && !hasExactMatch && (
              <button
                type="button"
                className="college-select-option is-custom-use"
                onClick={() => handleChooseOther(trimmedQuery)}
              >
                <Plus size={15} className="flex-shrink-0 text-purple" aria-hidden="true" />
                <span className="college-select-option-text">
                  Use &ldquo;{trimmedQuery}&rdquo; (Other college)
                </span>
              </button>
            )}
          </div>

          <div className="college-select-footer">
            <button
              type="button"
              role="option"
              aria-selected={isOther}
              className={`college-select-other-btn ${isOther ? 'is-selected' : ''}`}
              onClick={() => handleChooseOther(isOther ? value : '')}
            >
              <PenLine size={14} className="flex-shrink-0" aria-hidden="true" />
              <span>Other College / University (Enter Manually)</span>
            </button>
          </div>
        </div>
      )}

      {isOther && (
        <div className="college-other-box mt-2">
          <label htmlFor={otherInputId} className="register-field-label text-white small mb-1 d-block">
            {otherLabel}
          </label>
          <Form.Control
            ref={otherInputRef}
            id={otherInputId}
            type="text"
            className="dark-input"
            required={required}
            minLength={2}
            maxLength={160}
            placeholder={otherPlaceholder}
            value={value}
            onChange={(e) => onCustomChange?.(e.target.value)}
          />
          <div className="college-other-hint mt-1">
            Custom college name will be saved with your registration &amp; profile.
          </div>
        </div>
      )}
    </div>
  );
};

export default CollegeSelect;
