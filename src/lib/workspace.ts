import { Language } from '../types';

export interface WorkspaceGmailItem {
  id: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
}

export interface WorkspaceCalendarEvent {
  id: string;
  summary: string;
  start: string;
  end: string;
  location?: string;
  description?: string;
}

export interface WorkspaceDriveFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export interface WorkspaceContextResult {
  contextText: string;
  sourcesUsed: Array<'gmail' | 'calendar' | 'drive'>;
  tokenExpired?: boolean;
  errorMessage?: string;
}

function extractHeader(headers: Array<{ name?: string; value?: string }> | undefined, key: string): string {
  if (!headers) return '';
  const match = headers.find((h) => h.name?.toLowerCase() === key.toLowerCase());
  return match?.value || '';
}

function sanitizeSearchTerms(prompt: string): string {
  return prompt
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3)
    .slice(0, 4)
    .join(' ');
}

export async function fetchGmailMessagesSummary(
  accessToken: string,
  queryHint?: string
): Promise<{ items: WorkspaceGmailItem[]; unauthorized?: boolean }> {
  const params = new URLSearchParams({ maxResults: '6' });
  const trimmedHint = queryHint?.trim();
  if (trimmedHint) {
    params.set('q', trimmedHint);
  }

  const listRes = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${params.toString()}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (listRes.status === 401 || listRes.status === 403) {
    return { items: [], unauthorized: true };
  }
  if (!listRes.ok) {
    throw new Error(`Gmail API error (${listRes.status})`);
  }

  const listData = await listRes.json();
  const messageRefs: Array<{ id: string }> = Array.isArray(listData?.messages)
    ? listData.messages.slice(0, 5)
    : [];

  if (messageRefs.length === 0) {
    return { items: [] };
  }

  const details = await Promise.all(
    messageRefs.map(async (ref) => {
      try {
        const msgRes = await fetch(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(ref.id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
          {
            headers: { Authorization: `Bearer ${accessToken}` },
          }
        );
        if (!msgRes.ok) return null;
        const msgData = await msgRes.json();
        const headers = msgData?.payload?.headers;
        return {
          id: ref.id,
          subject: extractHeader(headers, 'Subject') || '(Sans objet)',
          from: extractHeader(headers, 'From') || 'Expéditeur inconnu',
          date: extractHeader(headers, 'Date') || '',
          snippet: String(msgData?.snippet || ''),
        } as WorkspaceGmailItem;
      } catch {
        return null;
      }
    })
  );

  return {
    items: details.filter((item): item is WorkspaceGmailItem => item !== null),
  };
}

export async function fetchCalendarEventsSummary(
  accessToken: string,
  queryHint?: string
): Promise<{ items: WorkspaceCalendarEvent[]; unauthorized?: boolean }> {
  const nowIso = new Date().toISOString();
  const params = new URLSearchParams({
    timeMin: nowIso,
    maxResults: '8',
    singleEvents: 'true',
    orderBy: 'startTime',
  });
  if (queryHint?.trim()) {
    params.set('q', queryHint.trim());
  }

  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (res.status === 401 || res.status === 403) {
    return { items: [], unauthorized: true };
  }
  if (!res.ok) {
    throw new Error(`Calendar API error (${res.status})`);
  }

  const data = await res.json();
  const rawItems: any[] = Array.isArray(data?.items) ? data.items : [];

  return {
    items: rawItems.map((ev) => ({
      id: String(ev.id || ''),
      summary: String(ev.summary || '(Événement sans titre)'),
      start: String(ev.start?.dateTime || ev.start?.date || ''),
      end: String(ev.end?.dateTime || ev.end?.date || ''),
      location: ev.location ? String(ev.location) : undefined,
      description: ev.description ? String(ev.description).slice(0, 180) : undefined,
    })),
  };
}

export async function fetchDriveFilesSummary(
  accessToken: string,
  queryHint?: string
): Promise<{ items: WorkspaceDriveFile[]; unauthorized?: boolean }> {
  const params = new URLSearchParams({
    pageSize: '8',
    orderBy: 'modifiedTime desc',
    fields: 'files(id,name,mimeType,modifiedTime,webViewLink)',
  });

  if (queryHint?.trim()) {
    const escaped = queryHint.trim().replace(/'/g, "\\'");
    params.set('q', `trashed = false and name contains '${escaped}'`);
  } else {
    params.set('q', 'trashed = false');
  }

  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (res.status === 401 || res.status === 403) {
    return { items: [], unauthorized: true };
  }
  if (!res.ok) {
    throw new Error(`Drive API error (${res.status})`);
  }

  const data = await res.json();
  const files: any[] = Array.isArray(data?.files) ? data.files : [];

  return {
    items: files.map((f) => ({
      id: String(f.id || ''),
      name: String(f.name || 'Sans nom'),
      mimeType: String(f.mimeType || ''),
      modifiedTime: f.modifiedTime ? String(f.modifiedTime) : undefined,
      webViewLink: f.webViewLink ? String(f.webViewLink) : undefined,
    })),
  };
}

export function detectWorkspaceIntents(prompt: string): {
  wantsGeneralOverview: boolean;
  wantsGmail: boolean;
  wantsCalendar: boolean;
  wantsDrive: boolean;
} {
  const lower = prompt.toLowerCase();

  const wantsGeneralOverview =
    /(google|workspace|mes\s+infos|infos\s+rapides|quick\s+info|résume|recap|briefing|vol|vols|flight|flights|commande|commandes|order|orders|colis|livraison|billets|ticket|tickets|réservation|booking)/i.test(
      lower
    );

  const wantsGmail =
    wantsGeneralOverview ||
    /(mail|e-mail|email|gmail|courriel|message|reçu|facture|invoice|confirmation|billet)/i.test(lower);

  const wantsCalendar =
    wantsGeneralOverview ||
    /(calendrier|calendar|agenda|événement|evenement|event|events|réunion|reunion|meeting|rendez-vous|rdv|planning|semaine|demain|aujourd'hui|today|tomorrow|schedule)/i.test(
      lower
    );

  const wantsDrive =
    wantsGeneralOverview ||
    /(drive|fichier|fichiers|document|documents|photo|photos|image|images|album|dossier|pdf|feuille)/i.test(
      lower
    );

  return { wantsGeneralOverview, wantsGmail, wantsCalendar, wantsDrive };
}

export function promptNeedsWorkspace(prompt: string): boolean {
  const { wantsGmail, wantsCalendar, wantsDrive } = detectWorkspaceIntents(prompt);
  return wantsGmail || wantsCalendar || wantsDrive;
}

export async function gatherWorkspaceContextForPrompt(
  prompt: string,
  accessToken: string | null,
  language: Language
): Promise<WorkspaceContextResult> {
  if (!accessToken) {
    return { contextText: '', sourcesUsed: [] };
  }

  const lower = prompt.toLowerCase();
  const { wantsGeneralOverview, wantsGmail, wantsCalendar, wantsDrive } = detectWorkspaceIntents(prompt);

  if (!wantsGmail && !wantsCalendar && !wantsDrive) {
    return { contextText: '', sourcesUsed: [] };
  }

  // Build targeted Gmail query for flights/orders when specifically asked
  let gmailQuery: string | undefined;
  if (/(vol|vols|flight|flights|avion|billet|embarquement)/i.test(lower)) {
    gmailQuery = 'flight OR vol OR booking OR reservation OR billet';
  } else if (/(commande|commandes|order|orders|colis|livraison|facture|receipt)/i.test(lower)) {
    gmailQuery = 'order OR commande OR delivery OR livraison OR invoice OR facture';
  } else if (!wantsGeneralOverview) {
    const keywords = sanitizeSearchTerms(prompt);
    if (keywords) gmailQuery = keywords;
  }

  try {
    const [gmailRes, calRes, driveRes] = await Promise.all([
      wantsGmail ? fetchGmailMessagesSummary(accessToken, gmailQuery) : Promise.resolve(null),
      wantsCalendar ? fetchCalendarEventsSummary(accessToken) : Promise.resolve(null),
      wantsDrive ? fetchDriveFilesSummary(accessToken) : Promise.resolve(null),
    ]);

    // Fallback to recent inbox if specific Gmail query returned empty
    let finalGmailItems = gmailRes?.items || [];
    if (wantsGmail && gmailQuery && finalGmailItems.length === 0 && !gmailRes?.unauthorized) {
      const fallbackGmail = await fetchGmailMessagesSummary(accessToken);
      finalGmailItems = fallbackGmail.items;
    }

    if (gmailRes?.unauthorized || calRes?.unauthorized || driveRes?.unauthorized) {
      return {
        contextText: '',
        sourcesUsed: [],
        tokenExpired: true,
        errorMessage:
          language === 'en'
            ? 'Your Google Workspace session expired. Please reconnect your Google apps.'
            : 'Votre session Google Workspace a expiré. Veuillez reconnecter vos applications Google.',
      };
    }

    const sections: string[] = [];
    const sourcesUsed: Array<'gmail' | 'calendar' | 'drive'> = [];

    if (wantsGmail) {
      sourcesUsed.push('gmail');
      if (finalGmailItems.length > 0) {
        sections.push(
          `[GMAIL - Messages récents / correspondants]\n` +
            finalGmailItems
              .map(
                (m, i) =>
                  `${i + 1}. Sujet: "${m.subject}" | De: ${m.from} | Date: ${m.date}\n   Extrait: ${m.snippet}`
              )
              .join('\n')
        );
      } else {
        sections.push('[GMAIL]\nAucun e-mail correspondant trouvé.');
      }
    }

    if (wantsCalendar) {
      sourcesUsed.push('calendar');
      const calItems = calRes?.items || [];
      if (calItems.length > 0) {
        sections.push(
          `[GOOGLE CALENDAR - Prochains événements]\n` +
            calItems
              .map(
                (e, i) =>
                  `${i + 1}. ${e.summary} | Début: ${e.start}${e.end ? ` | Fin: ${e.end}` : ''}${e.location ? ` | Lieu: ${e.location}` : ''}`
              )
              .join('\n')
        );
      } else {
        sections.push('[GOOGLE CALENDAR]\nAucun événement à venir trouvé dans l’agenda principal.');
      }
    }

    if (wantsDrive) {
      sourcesUsed.push('drive');
      const driveItems = driveRes?.items || [];
      if (driveItems.length > 0) {
        sections.push(
          `[GOOGLE DRIVE - Fichiers et photos récents]\n` +
            driveItems
              .map(
                (f, i) =>
                  `${i + 1}. ${f.name} (${f.mimeType})${f.modifiedTime ? ` | Modifié: ${f.modifiedTime}` : ''}${f.webViewLink ? ` | Lien: ${f.webViewLink}` : ''}`
              )
              .join('\n')
        );
      } else {
        sections.push('[GOOGLE DRIVE]\nAucun fichier ou photo récent trouvé.');
      }
    }

    if (sections.length === 0) {
      return { contextText: '', sourcesUsed: [] };
    }

    const header =
      language === 'en'
        ? `[VERIFIED GOOGLE WORKSPACE DATA FOR CURRENT SIGNED-IN USER — Use ONLY these real results when answering about the user's emails, events, flights, orders, files or photos. Do not invent unavailable items.]`
        : `[DONNÉES GOOGLE WORKSPACE RÉELLES DE L'UTILISATEUR CONNECTÉ — Utilise UNIQUEMENT ces données vérifiées pour répondre sur ses e-mails, événements, vols, commandes, fichiers ou photos. N'invente aucune information absente.]`;

    return {
      contextText: `${header}\n\n${sections.join('\n\n')}`,
      sourcesUsed,
    };
  } catch (err: any) {
    console.warn('[Workspace] Error fetching Google Workspace context:', err);
    return {
      contextText: '',
      sourcesUsed: [],
      errorMessage: err?.message || 'Erreur Google Workspace',
    };
  }
}
