import React from "react";
import "./HostCompletionBadge.css";
import { Localized } from "../i18n";

export default function HostCompletionBadge() {
  return <span className="hostCompletionBadge" title="Kompletan profil označava popunjenost podataka, ne potvrdu identiteta, licenci, osiguranja, poslovanja ili bezbednosti.">
    <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m12 3 2.3 1.6 2.8-.1.9 2.6 2.3 1.7-.9 2.7.9 2.7-2.3 1.7-.9 2.6-2.8-.1L12 20l-2.3-1.6-2.8.1-.9-2.6-2.3-1.7.9-2.7-.9-2.7 2.3-1.7.9-2.6 2.8.1L12 3Z"/><path d="m8.8 11.9 2 2 4.6-4.6"/></svg>
    <Localized text="Kompletan profil"/>
  </span>;
}
