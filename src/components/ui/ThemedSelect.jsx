import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { useDropdownPlacement } from '../../lib/useDropdownPlacement';
import './CollegeSelect.scss';

/**
 * Custom dark/light theme-aware select dropdown with optional search filtering.
 * Replaces native browser <select> popups while keeping combobox input semantics
 * compatible with keyboard navigation and test change events.
 */
const ThemedSelect = ({
  id,
  name,
  ariaLabel,
  value = '',
  onChange,
  options = [],
  groups = null,
  placeholder = 'Select an option...',
  searchable = false,
  searchPlaceholder = 'Type to search...',
  disabled = false,
  required = false,
  className = '',
  inputClassName = '',
  emptyText = 'No matching options found.',
}) => {
  const rootRef = useRef(null);
  const inputRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const { dropUp, maxHeight } = useDropdownPlacement(rootRef, open, 280);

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

  const normalizedGroups = useMemo(() => {
    if (Array.isArray(groups) && groups.length > 0) {
      return groups.filter((g) => Array.isArray(g.options) && g.options.length > 0);
    }
    if (Array.isArray(options) && options.length > 0) {
      return [{ label: '', options }];
    }
    return [];
  }, [groups, options]);

  const flatOptions = useMemo(
    () => normalizedGroups.flatMap((g) => g.options),
    [normalizedGroups],
  );

  const selectedOption = useMemo(
    () => flatOptions.find((opt) => String(opt.value) === String(value)) || null,
    [flatOptions, value],
  );

  const trimmedQuery = query.trim().toLowerCase();

  const filteredGroups = useMemo(() => {
    if (!searchable || !trimmedQuery) return normalizedGroups;
    const tokens = trimmedQuery.split(/\s+/).filter(Boolean);
    return normalizedGroups
      .map((group) => ({
        ...group,
        options: group.options.filter((opt) => {
          const hay = `${opt.label} ${group.label || ''}`.toLowerCase();
          return tokens.every((t) => hay.includes(t));
        }),
      }))
      .filter((group) => group.options.length > 0);
  }, [normalizedGroups, searchable, trimmedQuery]);

  const handleChoose = (nextValue) => {
    setOpen(false);
    setQuery('');
    onChange?.(nextValue);
  };

  const handleInputChange = (e) => {
    if (disabled) return;
    const raw = e.target.value;
    const trimmed = raw.trim().toLowerCase();
    const exact = flatOptions.find(
      (opt) =>
        !opt.disabled &&
        (String(opt.value).toLowerCase() === trimmed ||
          String(opt.label).toLowerCase() === trimmed),
    );
    if (exact && !open) {
      handleChoose(exact.value);
      return;
    }
    if (!searchable) return;
    if (!open) setOpen(true);
    setQuery(raw);
  };

  const handleKeyDown = (e) => {
    if (disabled) return;
    if (e.key === 'Escape') {
      setOpen(false);
      setQuery('');
      inputRef.current?.blur();
      return;
    }
    if (e.key === 'Enter' || (e.key === ' ' && !searchable)) {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setQuery('');
        return;
      }
      const firstGroup = filteredGroups[0];
      const firstEnabled = firstGroup?.options?.find((opt) => !opt.disabled);
      if (firstEnabled) {
        handleChoose(firstEnabled.value);
      }
    }
  };

  const displayValue = open && searchable
    ? query
    : (selectedOption ? selectedOption.label : '');

  return (
    <div
      className={`college-select-root ${open ? 'is-open' : ''} ${disabled ? 'is-disabled' : ''} ${className}`.trim()}
      ref={rootRef}
    >
      <div className={`college-select-control ${open ? 'is-open' : ''}`}>
        {searchable && (
          <Search size={15} className="college-select-icon-left" aria-hidden="true" />
        )}
        <input
          ref={inputRef}
          id={id}
          name={name}
          type="text"
          role="combobox"
          aria-label={ariaLabel}
          aria-expanded={open}
          aria-controls={id ? `${id}-listbox` : undefined}
          aria-autocomplete={searchable ? 'list' : 'none'}
          autoComplete="off"
          readOnly={!searchable}
          disabled={disabled}
          required={Boolean(searchable && required && !value)}
          className={`dark-input ${searchable ? 'college-select-input' : 'themed-select-readonly'} ${inputClassName}`.trim()}
          placeholder={open && searchable ? searchPlaceholder : placeholder}
          value={displayValue}
          onFocus={() => {
            if (!disabled && searchable) {
              setOpen(true);
              setQuery('');
            }
          }}
          onClick={() => {
            if (disabled) return;
            if (searchable) {
              if (!open) {
                setOpen(true);
                setQuery('');
              }
            } else {
              setOpen((prev) => !prev);
            }
          }}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
        />
        {!searchable && required && !disabled && (
          <input
            type="text"
            tabIndex={-1}
            aria-hidden="true"
            required
            value={value || ''}
            onChange={() => {}}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              opacity: 0,
              pointerEvents: 'none',
            }}
          />
        )}
        {open && searchable && query ? (
          <button
            type="button"
            className="college-select-icon-btn"
            aria-label="Clear search"
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
          >
            <X size={15} aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            className="college-select-icon-btn"
            aria-label={open ? 'Close options' : 'Open options'}
            disabled={disabled}
            tabIndex={-1}
            onClick={() => {
              if (disabled) return;
              if (open) {
                setOpen(false);
                setQuery('');
              } else {
                setOpen(true);
                setQuery('');
                inputRef.current?.focus();
              }
            }}
          >
            <ChevronDown size={16} className={open ? 'is-rotated' : ''} aria-hidden="true" />
          </button>
        )}
      </div>

      {open && !disabled && (
        <div
          id={id ? `${id}-listbox` : undefined}
          role="listbox"
          className={`college-select-menu${dropUp ? ' is-dropup' : ''}`}
          style={{ '--cs-menu-max-h': `${maxHeight}px` }}
        >
          <div className="college-select-scroll">
            {filteredGroups.length > 0 ? (
              filteredGroups.map((group) => (
                <div key={group.label || 'default'} className="college-select-group">
                  {group.label && (
                    <div className="college-select-group-label">{group.label}</div>
                  )}
                  {group.options.map((opt) => {
                    const selected = String(value) === String(opt.value);
                    const isOptDisabled = Boolean(opt.disabled);
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        aria-disabled={isOptDisabled}
                        disabled={isOptDisabled}
                        className={`college-select-option ${selected ? 'is-selected' : ''} ${isOptDisabled ? 'is-disabled' : ''}`}
                        onClick={() => {
                          if (!isOptDisabled) handleChoose(opt.value);
                        }}
                      >
                        <span className="college-select-option-text">{opt.label}</span>
                        {selected && <Check size={15} className="flex-shrink-0 text-purple" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              ))
            ) : (
              <div className="college-select-empty">{emptyText}</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default ThemedSelect;
