"use client";

import { useId, useMemo, useState } from "react";
import type { ProducerCreditEntry } from "@/lib/producer-credits";
import "./producer-credits-field.css";

export type ProducerProfilePickerOption = {
    id: string;
    name: string;
};

type Props = {
    label?: string;
    value: ProducerCreditEntry[];
    onChange: (next: ProducerCreditEntry[]) => void;
    profiles: ProducerProfilePickerOption[];
    disabled?: boolean;
    className?: string;
};

function creditKey(entry: ProducerCreditEntry, index: number) {
    return `${entry.producerProfileId || "external"}:${entry.displayName}:${index}`;
}

export function ProducerCreditsField({
    label = "Producer credits",
    value,
    onChange,
    profiles,
    disabled = false,
    className = "",
}: Props) {
    const baseId = useId();
    const [search, setSearch] = useState("");
    const [externalName, setExternalName] = useState("");

    const filteredProfiles = useMemo(() => {
        const needle = search.trim().toLowerCase();
        const usedIds = new Set(value.map((entry) => entry.producerProfileId).filter(Boolean));
        return profiles
            .filter((profile) => profile.id && !usedIds.has(profile.id))
            .filter((profile) => !needle || profile.name.toLowerCase().includes(needle))
            .slice(0, 8);
    }, [profiles, search, value]);

    function addRegistered(profile: ProducerProfilePickerOption) {
        if (!profile.id || disabled) {
            return;
        }
        if (value.some((entry) => entry.producerProfileId === profile.id)) {
            return;
        }
        onChange([
            ...value,
            { producerProfileId: profile.id, displayName: profile.name.trim() || "Producer" },
        ]);
        setSearch("");
    }

    function addExternal() {
        const name = externalName.trim();
        if (!name || disabled) {
            return;
        }
        if (value.some((entry) => entry.displayName.toLowerCase() === name.toLowerCase())) {
            setExternalName("");
            return;
        }
        onChange([...value, { producerProfileId: null, displayName: name }]);
        setExternalName("");
    }

    function removeAt(index: number) {
        if (disabled) {
            return;
        }
        onChange(value.filter((_, i) => i !== index));
    }

    return (
        <div className={`mdb-producer-credits wide ${className}`.trim()}>
            <span className="mdb-producer-credits-label">{label}</span>
            {value.length === 0 ? (
                <p className="mdb-producer-credits-empty">No producer assigned.</p>
            ) : (
                <ul className="mdb-producer-credits-list">
                    {value.map((entry, index) => (
                        <li key={creditKey(entry, index)}>
                            <span>
                                {entry.displayName}
                                {entry.producerProfileId ? (
                                    <small className="mdb-producer-credits-badge">MDB producer</small>
                                ) : (
                                    <small className="mdb-producer-credits-badge external">External</small>
                                )}
                            </span>
                            <button
                                type="button"
                                className="mdb-producer-credits-remove"
                                onClick={() => removeAt(index)}
                                disabled={disabled}
                                aria-label={`Remove producer credit ${entry.displayName}`}
                            >
                                Remove
                            </button>
                        </li>
                    ))}
                </ul>
            )}

            <div className="mdb-producer-credits-add-registered">
                <label htmlFor={`${baseId}-search`}>Search MDB producers</label>
                <input
                    id={`${baseId}-search`}
                    type="search"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Type a producer name"
                    disabled={disabled}
                    autoComplete="off"
                />
                {search.trim() && filteredProfiles.length > 0 ? (
                    <ul className="mdb-producer-credits-suggestions" role="listbox">
                        {filteredProfiles.map((profile) => (
                            <li key={profile.id}>
                                <button type="button" onClick={() => addRegistered(profile)} disabled={disabled}>
                                    {profile.name}
                                </button>
                            </li>
                        ))}
                    </ul>
                ) : null}
            </div>

            <div className="mdb-producer-credits-add-external">
                <label htmlFor={`${baseId}-external`}>Or enter external producer name</label>
                <div className="mdb-producer-credits-external-row">
                    <input
                        id={`${baseId}-external`}
                        type="text"
                        value={externalName}
                        onChange={(event) => setExternalName(event.target.value)}
                        placeholder="Producer name (no MDB account required)"
                        disabled={disabled}
                        maxLength={120}
                    />
                    <button type="button" onClick={addExternal} disabled={disabled || !externalName.trim()}>
                        Add
                    </button>
                </div>
            </div>
        </div>
    );
}