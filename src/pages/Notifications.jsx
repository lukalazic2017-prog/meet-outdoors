import "./MarketplaceFlow.css";
import { isMarketplaceNotice, marketplaceNoticeMeta, marketplaceNoticeTarget } from "../utils/marketplaceFlow";
import { Localized } from "../i18n";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Link } from "react-router-dom";
import { supabase } from "../supabaseClient";
import { useAuth } from "../context/AuthContext";

import { supportsWebPush, enableWebPush, disableWebPush } from "../webPush";

function PushSettings({ userId }) {
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState("");
  const supported = supportsWebPush();
  const configured = Boolean(process.env.REACT_APP_VAPID_PUBLIC_KEY);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        if (!supported) return;
        const registration = await navigator.serviceWorker.getRegistration("/");
        const subscription = await registration?.pushManager.getSubscription();
        if (!subscription) return;
        const { data, error } = await supabase.from("web_push_subscriptions").select("id").eq("user_id", userId).eq("endpoint", subscription.endpoint).maybeSingle();
        if (error) throw error;
        if (active) setEnabled(Boolean(data));
      } catch {
        if (active) setMessage("Status obaveštenja trenutno nije dostupan.");
      } finally {
        if (active) setBusy(false);
      }
    }
    load();
    return () => { active = false; };
  }, [userId, supported]);
  async function toggle() {
    setBusy(true);
    setMessage("");
    try {
      if (enabled) await disableWebPush();
      else await enableWebPush();
      setEnabled(!enabled);
    } catch (error) {
      setMessage(error.message === "PUSH_PERMISSION_DENIED" ? "Dozvoli obaveštenja u podešavanjima uređaja." : "Promena nije uspela. Pokušaj ponovo.");
    } finally { setBusy(false); }
  }
  return <section aria-label="Push obaveštenja" style={{background:"#fff",border:"1px solid #dce5e1",borderRadius:18,padding:18,marginBottom:18,display:"flex",flexWrap:"wrap",alignItems:"center",gap:14}}>
    <span style={{color:"#087e82"}}><Icon name="bell" size={24}/></span>
    <div style={{flex:"1 1 200px"}}><strong>Obaveštenja na uređaju</strong><p style={{margin:"5px 0",fontSize:14,color:"#52635d"}}>{!supported ? "Ovaj uređaj ili pregledač ne podržava push obaveštenja." : !configured ? "Telefonska obaveštenja uskoro će biti dostupna." : "Primaj novosti i kada aplikacija nije otvorena."}</p>{message && <p role="status">{message}</p>}</div>
    <button type="button" aria-pressed={enabled} disabled={busy || !supported || (!configured && !enabled)} onClick={toggle} style={{border:0,borderRadius:12,padding:"12px 16px",background:enabled?"#e8f1ed":"#153d3c",color:enabled?"#153d3c":"#fff",fontWeight:700,opacity:busy||!supported||(!configured&&!enabled)?0.55:1}}>{busy?"Učitavanje…":enabled?"Isključi":"Uključi"}</button>
  </section>;
}

function Icon({ name, size = 20, strokeWidth = 2 }) {
  const paths = {
    bell: (
      <>
        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
        <path d="M10 21h4" />
      </>
    ),
    calendar: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M16 3v4M8 3v4M3 10h18" />
      </>
    ),
    message: (
      <>
        <path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4Z" />
        <path d="M8 9h8M8 13h5" />
      </>
    ),
    heart: (
      <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z" />
    ),
    star: (
      <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-2.9-5.6 2.9 1.1-6.2L3 9.6l6.2-.9L12 3Z" />
    ),
    users: (
      <>
        <circle cx="9" cy="8" r="3" />
        <path d="M3 20v-2a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v2" />
        <path d="M16 4.5a3 3 0 0 1 0 6M17 13a5 5 0 0 1 4 5v2" />
      </>
    ),
    user: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21a8 8 0 0 1 16 0" />
      </>
    ),
    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    arrowRight: (
      <>
        <path d="M5 12h14" />
        <path d="m13 6 6 6-6 6" />
      </>
    ),
    refresh: (
      <>
        <path d="M20 7v5h-5M4 17v-5h5" />
        <path d="M18.4 9A7 7 0 0 0 6 6.5L4 9M5.6 15A7 7 0 0 0 18 17.5l2-2.5" />
      </>
    ),
    alert: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v5M12 16h.01" />
      </>
    ),
    inbox: (
      <>
        <path d="M4 4h16l2 11v5H2v-5Z" />
        <path d="M2 15h6l2 3h4l2-3h6" />
      </>
    ),
    sparkle: (
      <>
        <path d="m12 3 1.1 3.3L16 8l-2.9 1.7L12 13l-1.1-3.3L8 8l2.9-1.7L12 3Z" />
        <path d="m18 14 .7 2.3L21 17l-2.3.7L18 20l-.7-2.3L15 17l2.3-.7L18 14Z" />
      </>
    ),
    shield: (
      <>
        <path d="M12 3 5 6v5c0 4.6 2.9 8.4 7 10 4.1-1.6 7-5.4 7-10V6l-7-3Z" />
        <path d="m9 12 2 2 4-4" />
      </>
    ),
    check: <path d="m5 12 4 4L19 6" />,
    x: (
      <>
        <path d="M18 6 6 18" />
        <path d="m6 6 12 12" />
      </>
    ),
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

function formatDate(value) {
  if (!value) return "Nepoznato vreme";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Nepoznato vreme";
  }

  return new Intl.DateTimeFormat("sr-Latn-RS", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function relativeTime(value) {
  if (!value) return "";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  const difference = Date.now() - date.getTime();
  const minutes = Math.floor(difference / 60000);
  const hours = Math.floor(difference / 3600000);
  const days = Math.floor(difference / 86400000);

  if (minutes < 1) return "Upravo sada";
  if (minutes < 60) return `Pre ${minutes} min`;
  if (hours < 24) return `Pre ${hours} h`;
  if (days === 1) return "Juče";
  if (days < 7) return `Pre ${days} dana`;

  return formatDate(value);
}

function notificationMeta(notification) {
  if(notification.type?.startsWith("lesson_pass_"))return {icon:"calendar",label:"Paket časova",tone:"green",actionLabel:"Otvori pakete",priority:notification.type==="lesson_pass_request"?"action":"info"};
  if(notification.type==="staff_booking_assigned")return {icon:"calendar",label:"Moj raspored",tone:"green",actionLabel:"Otvori raspored"};
  const marketplace=marketplaceNoticeMeta(notification);
  if(marketplace)return marketplace;
  if (["booking_response_due","booking_start_host","booking_start_guest"].includes(notification.type)) return {icon:"calendar",label:notification.type==="booking_response_due"?"Rok odgovora":"Predstojeća rezervacija",tone:"gold",actionLabel:"Otvori rezervaciju",priority:"action"};
  if (notification.type === "host_booking_setup") return { icon: "user", label: "Podešavanje rezervacija", tone: "gold", actionLabel: "Otvori poslovni panel", priority: "action" };
  if (notification.type === "host_profile_completion") return { icon: "user", label: "Profil domaćina", tone: "gold", actionLabel: "Dopuni profil", priority: "action" };
  if (notification.type === "package_review_reply") return {icon:"star",label:"Odgovor domaćina",tone:"gold",actionLabel:"Pogledaj odgovor",priority:"info"};
  if (notification.type === "new_package_review") return {icon:"star",label:"Nova recenzija",tone:"gold",actionLabel:"Moje recenzije",priority:"action"};

  const text = [
    notification.type,
    notification.title,
    notification.message,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  if (notification.type === "event_application_confirmed") {
    return {
      icon: "check",
      label: "Prijava potvrđena",
      tone: "success",
      actionLabel: "Otvori avanturu",
      priority: "status",
    };
  }

  if (notification.type === "event_application_rejected") {
    return {
      icon: "x",
      label: "Prijava odbijena",
      tone: "danger",
      actionLabel: "Otvori avanturu",
      priority: "status",
    };
  }

  if (notification.type === "event_application_cancelled") {
    return {
      icon: "x",
      label: "Prijava otkazana",
      tone: "neutral",
      actionLabel: "Otvori avanturu",
      priority: "status",
    };
  }

  if (notification.type === "event_joined") {
    return {
      icon: "users",
      label: "Nova prijava",
      tone: "purple",
      actionLabel: "Pregledaj prijavu",
      priority: "action",
    };
  }

  if (notification.type === "event_chat_message") {
    return {
      icon: "message",
      label: "Grupni chat",
      tone: "blue",
      actionLabel: "Otvori chat",
      priority: "action",
    };
  }

  if (notification.type === "event_comment") {
    return {
      icon: "message",
      label: "Novi komentar",
      tone: "blue",
      actionLabel: "Otvori avanturu",
      priority: "info",
    };
  }

  if (
    text.includes("booking") ||
    text.includes("rezerv")
  ) {
    return {
      icon: "users",
      label: "Rezervacija",
      tone: "purple",
      actionLabel: "Pogledaj detalje",
    };
  }

  if (
    text.includes("comment") ||
    text.includes("komentar")
  ) {
    return {
      icon: "message",
      label: "Komentar",
      tone: "blue",
      actionLabel: "Pogledaj detalje",
    };
  }

  if (
    text.includes("review") ||
    text.includes("recenz")
  ) {
    return {
      icon: "star",
      label: "Recenzija",
      tone: "gold",
      actionLabel: "Pogledaj detalje",
    };
  }

  if (
    text.includes("interest") ||
    text.includes("zainteres")
  ) {
    return {
      icon: "heart",
      label: "Interesovanje",
      tone: "rose",
      actionLabel: "Pogledaj detalje",
    };
  }

  if (
    text.includes("event") ||
    text.includes("događ")
  ) {
    return {
      icon: "calendar",
      label: "Događaj",
      tone: "green",
      actionLabel: "Pogledaj detalje",
    };
  }

  if (
    text.includes("welcome") ||
    text.includes("dobrodo")
  ) {
    return {
      icon: "sparkle",
      label: "MeetOutdoors",
      tone: "lime",
      actionLabel: null,
    };
  }

  return {
    icon: "bell",
    label: "Obaveštenje",
    tone: "neutral",
    actionLabel: null,
  };
}

function NotificationCard({
  notification,
  onOpen,
  profile,
}) {
  const meta = notificationMeta(notification);

  const target =
  notification.type?.startsWith("lesson_pass_") ? (notification.type==="lesson_pass_request"?"/dashboard?section=clients#lesson-passes":"/my-bookings#lesson-passes") : notification.type === "staff_booking_assigned" ? "/staff" : isMarketplaceNotice(notification) ? marketplaceNoticeTarget(notification,profile?.role) : notification.type?.startsWith("invoice_") || notification.type==="booking_commission" ? "/dashboard"
    : notification.booking_id && notification.type?.startsWith("booking_") ? ((notification.type==="booking_request" || (profile?.role==="host" && !["booking_approved","booking_rejected","booking_expired","booking_start_guest"].includes(notification.type)))?"/host-bookings":"/my-bookings")+"#booking-"+notification.booking_id
    : notification.type === "host_booking_setup" ? "/dashboard#booking-setup"
    : notification.type === "host_profile_completion" ? "/edit-profile"
    : notification.type === "package_review_reply" && notification.booking_id
    ? `/my-bookings#booking-${notification.booking_id}`
    : notification.type === "new_package_review" && profile?.role === "host" && profile?.username
    ? `/h/${encodeURIComponent(profile.username)}?section=reviews#host-reviews`
          : notification.type === "event_chat_message" &&
              notification.event_id
            ? `/event/${notification.event_id}?chat=1`

            : notification.event_id
              ? `/event/${notification.event_id}`

              : null;

  const unread = notification.is_read !== true;
  const isAdventure = isMarketplaceNotice(notification);

  const isRecent =
    notification.created_at &&
    Date.now() - new Date(notification.created_at).getTime() <
      1000 * 60 * 60 * 24 * 7;

  const ageClass = isRecent ? "recentNotification" : "olderNotification";

  const body = (
    <>
      <span
        className={`notificationIcon ${meta.tone}`}
      >
        <Icon name={meta.icon} size={20} />
      </span>

      <div className="notificationBody">
        <div className="notificationMeta">
          <div className="metaLeft">
            <span>{notification.type === "host_profile_completion" ? <Localized text={meta.label} /> : meta.label}</span>
            {meta.priority === "action" && (
              <b className="priorityBadge action">Akcija</b>
            )}
            {meta.priority === "status" && (
              <b className="priorityBadge status">Status</b>
            )}
            {unread && <em>Novo</em>}
          </div>

          <small>
            <Icon name="clock" size={13} />
            {relativeTime(notification.created_at)}
          </small>
        </div>

        <h3>
          {notification.type === "host_profile_completion" ? <Localized text="Dopuni profil domaćina" /> : notification.title || "Novo obaveštenje"}
        </h3>

        <p>
          {notification.type === "host_profile_completion" ? <Localized text="Dopuni obavezne podatke da bi tvoj profil bio kompletan i da bi mogao da koristiš sve funkcije za domaćine." /> : notification.message ||
            "Imaš novu aktivnost na svom MeetOutdoors nalogu."}
        </p>

        <div className="notificationBottom">
          <small>
            {formatDate(notification.created_at)}
          </small>

          <div className="notificationBottomRight">
            <span className={`readState ${unread ? "isUnread" : "isRead"}`}>
              {unread ? "Nepročitano" : "Pročitano"}
            </span>

            {target && (
              <span className="detailAction">
                {notification.type === "host_profile_completion" ? <Localized text="Dopuni profil" /> : meta.actionLabel || "Pogledaj detalje"}
                <Icon name="arrowRight" size={15} />
              </span>
            )}
          </div>
        </div>
      </div>

      {unread && <span className="unreadDot" />}
    </>
  );

  const className = [
    "notificationCard",
    unread ? "unread" : "read",
    isAdventure ? "adventureCard" : "",
    meta.priority ? `priority-${meta.priority}` : "",
    ageClass,
  ]
    .filter(Boolean)
    .join(" ");

  if (target) {
    return (
      <Link
        to={target}
        className={className}
        onClick={() => onOpen(notification)}
      >
        {body}
      </Link>
    );
  }

  return (
    <article
      className={className}
      onClick={() => onOpen(notification)}
      role={unread?"button":undefined}
      tabIndex={unread?0:undefined}
      aria-label={unread?"Označi obaveštenje kao pročitano":undefined}
      onKeyDown={e=>{if(unread&&(e.key==="Enter"||e.key===" ")){e.preventDefault();onOpen(notification);}}}
      style={{
        cursor: unread ? "pointer" : "default",
      }}
    >
      {body}
    </article>
  );
}

function LoadingState() {
  return (
    <>
      <NotificationsStyles />

      <main className="statePage">
        <div className="stateCard">
          <span className="loader" />
          <h1>Učitavanje obaveštenja</h1>
          <p>
            Proveravamo šta je novo na tvom nalogu.
          </p>
        </div>
      </main>
    </>
  );
}

function notificationDay(value){
  const now=new Date(), date=new Date(value);
  if(!value||Number.isNaN(date.getTime()))return "Ranije";
  if(date.toDateString()===now.toDateString())return "Danas";
  const yesterday=new Date(now);yesterday.setDate(yesterday.getDate()-1);
  if(date.toDateString()===yesterday.toDateString())return "Juče";
  return "Ranije";
}
export default function Notifications() {
  const {
    profile,
    loading: authLoading,
    needsProfileCompletion,
  } = useAuth();

  const [notifications, setNotifications] =
    useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [markingAll, setMarkingAll] =
    useState(false);
  const [filter, setFilter] = useState("all");
  const [showPush,setShowPush]=useState(false);
  const [visibleCount, setVisibleCount] = useState(8);

  const loadNotifications = useCallback(async () => {
    if (!profile?.id) {
      setNotifications([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const {
        data,
        error: notificationsError,
      } = await supabase
        .from("notifications")
        .select("id,user_id,type,title,message,event_id,package_id,place_id,booking_id,adventure_intent_id,is_read,created_at")
        .eq("user_id", profile.id)
        .order("created_at", {
          ascending: false,
        });

      if (notificationsError) {
        throw notificationsError;
      }

      setNotifications(data || []);
    } catch (loadError) {
      console.error(
        "Greška pri učitavanju obaveštenja:",
        loadError
      );
      setNotifications([]);
      setError(
        loadError.message ||
          "Obaveštenja trenutno nije moguće učitati."
      );
    } finally {
      setLoading(false);
    }
  }, [profile?.id]);

  const markAsRead = useCallback(
    async (notification) => {
      if (
        !profile?.id ||
        !notification?.id ||
        notification.is_read === true
      ) {
        return;
      }

      setNotifications((current) =>
        current.map((item) =>
          item.id === notification.id
            ? {
                ...item,
                is_read: true,
              }
            : item
        )
      );

      const { error: readError } = await supabase
        .from("notifications")
        .update({
          is_read: true,
        })
        .eq("id", notification.id)
        .eq("user_id", profile.id);

      if (readError) {
        console.error(
          "Greška pri označavanju obaveštenja kao pročitanog:",
          readError
        );

        setNotifications((current) =>
          current.map((item) =>
            item.id === notification.id
              ? {
                  ...item,
                  is_read: false,
                }
              : item
          )
        );
      }
    },
    [profile?.id]
  );

  const markAllAsRead = useCallback(async () => {
    if (!profile?.id || markingAll) return;

    const hasUnread = notifications.some(
      (item) => item.is_read !== true
    );

    if (!hasUnread) return;

    setMarkingAll(true);

    const previousNotifications = notifications;

    setNotifications((current) =>
      current.map((item) => ({
        ...item,
        is_read: true,
      }))
    );

    try {
      const { error: readAllError } =
        await supabase
          .from("notifications")
          .update({
            is_read: true,
          })
          .eq("user_id", profile.id)
          .or("is_read.eq.false,is_read.is.null");

      if (readAllError) {
        throw readAllError;
      }
    } catch (readAllError) {
      console.error(
        "Greška pri označavanju svih obaveštenja kao pročitanih:",
        readAllError
      );

      setNotifications(previousNotifications);

      setError(
        readAllError.message ||
          "Nije moguće označiti sva obaveštenja kao pročitana."
      );
    } finally {
      setMarkingAll(false);
    }
  }, [
    profile?.id,
    markingAll,
    notifications,
  ]);

  useEffect(() => {
    if (authLoading) return;

    loadNotifications();
  }, [authLoading, loadNotifications]);

  useEffect(() => {
    if (!profile?.id) return;

    const channel = supabase
      .channel(
        `notifications-realtime-${profile.id}`
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${profile.id}`,
        },
        (payload) => {
          const newNotification = payload.new;

          setNotifications((current) => {
            const exists = current.some(
              (item) =>
                item.id === newNotification.id
            );

            if (exists) {
              return current;
            }

            return [
              newNotification,
              ...current,
            ];
          });
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${profile.id}`,
        },
        (payload) => {
          const updatedNotification =
            payload.new;

          setNotifications((current) =>
            current.map((item) =>
              item.id ===
              updatedNotification.id
                ? updatedNotification
                : item
            )
          );
        }
      )
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${profile.id}`,
        },
        (payload) => {
          const deletedId =
            payload.old?.id;

          if (!deletedId) return;

          setNotifications((current) =>
            current.filter(
              (item) =>
                item.id !== deletedId
            )
          );
        }
      )
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR") {
          console.error(
            "Realtime notifications channel error"
          );
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [profile?.id]);

  useEffect(() => {
    setVisibleCount(8);
  }, [filter]);

  const eventApplicationTypes = useMemo(
    () => [
      "event_joined",
      "event_application_confirmed",
      "event_application_rejected",
      "event_application_cancelled",
    ],
    []
  );

  const chatTypes = useMemo(
    () => ["event_chat_message"],
    []
  );

  const interactionTypes = useMemo(
    () => ["event_comment", "comment", "review", "interest"],
    []
  );

  const categoryCounts = useMemo(() => {
    const matchesInteraction = (notification) => {
      const searchable = [
        notification.type,
        notification.title,
        notification.message,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return (
        interactionTypes.includes(notification.type) ||
        searchable.includes("comment") ||
        searchable.includes("komentar") ||
        searchable.includes("review") ||
        searchable.includes("recenz") ||
        searchable.includes("interest") ||
        searchable.includes("zainteres")
      );
    };

    return {
      personal: notifications.filter(
        (notification) =>
          notification.type === "host_booking_setup" ||
          notification.type === "host_profile_completion" ||
          notification.type === "event_application_confirmed" ||
          notification.type === "event_application_rejected" ||
          notification.type === "adventure_offer" ||
          notification.type === "adventure_offer_accepted" ||
          notification.type === "adventure_offer_rejected"
      ).length,
      applications: notifications.filter((notification) =>
        eventApplicationTypes.includes(notification.type)
      ).length,
      messages: notifications.filter((notification) =>
        chatTypes.includes(notification.type)
      ).length,
      agent: notifications.filter(isMarketplaceNotice).length,
      unread: notifications.filter(n=>n.is_read!==true).length,
      action: notifications.filter(n=>n.is_read!==true&&notificationMeta(n).priority==="action").length,
      bookings:notifications.filter(n=>n.type?.startsWith("booking_")||n.type?.startsWith("invoice_")).length,
      interactions: notifications.filter(matchesInteraction).length,
    };
  }, [notifications, eventApplicationTypes, chatTypes, interactionTypes]);

  const filteredNotifications = useMemo(() => {
    if(filter==="unread")return notifications.filter(n=>n.is_read!==true);
    if(filter==="action")return notifications.filter(n=>n.is_read!==true&&notificationMeta(n).priority==="action");
    if(filter==="bookings")return notifications.filter(n=>n.type?.startsWith("booking_")||n.type?.startsWith("invoice_"));
    if (filter === "personal") {
      return notifications.filter(
        (notification) =>
          notification.type === "host_booking_setup" ||
          notification.type === "host_profile_completion" ||
          notification.type === "event_application_confirmed" ||
          notification.type === "event_application_rejected" ||
          notification.type === "adventure_offer" ||
          notification.type === "adventure_offer_accepted" ||
          notification.type === "adventure_offer_rejected"
      );
    }

    if (filter === "applications") {
      return notifications.filter((notification) =>
        eventApplicationTypes.includes(notification.type)
      );
    }

    if (filter === "messages") {
      return notifications.filter((notification) =>
        chatTypes.includes(notification.type)
      );
    }

    if (filter === "agent") {
      return notifications.filter((notification) =>
        isMarketplaceNotice(notification)
      );
    }

    if (filter === "interactions") {
      return notifications.filter((notification) => {
        const searchable = [
          notification.type,
          notification.title,
          notification.message,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();

        return (
          interactionTypes.includes(notification.type) ||
          searchable.includes("comment") ||
          searchable.includes("komentar") ||
          searchable.includes("review") ||
          searchable.includes("recenz") ||
          searchable.includes("interest") ||
          searchable.includes("zainteres")
        );
      });
    }

    return notifications;
  }, [
    notifications,
    filter,
    eventApplicationTypes,
    chatTypes,
    interactionTypes,
  ]);

  const visibleNotifications = useMemo(
    () => filteredNotifications.slice(0, visibleCount),
    [filteredNotifications, visibleCount]
  );

  const hasMore = visibleCount < filteredNotifications.length;

  const unreadCount = useMemo(
    () =>
      notifications.filter(
        (notification) =>
          notification.is_read !== true
      ).length,
    [notifications]
  );

  if (authLoading || loading) {
    return <LoadingState />;
  }

  return (
    <>
      <NotificationsStyles />
      <main className="notificationsPage ntFinal">
        <div className="ntShell">
          <header className="ntHeader">
            <div><span className="ntEyebrow">MEETOUTDOORS</span><h1><Localized text="Obaveštenja" /></h1><p>Potražnje, nove ponude, odgovori i rezervacije — sve na jednom mestu.</p></div>
            <button type="button" className="ntRefresh" onClick={loadNotifications} aria-label="Osveži obaveštenja"><Icon name="refresh" size={19}/></button>
          </header>
          {profile?.role === "host" && needsProfileCompletion && (
            <Link to="/edit-profile" style={{ color: "#233d32", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
              <Localized text="Dopuni profil" /><Icon name="arrowRight" size={16} />
            </Link>
          )}
          {profile?.id && <div className="mf-notification-settings"><button type="button" aria-expanded={showPush} onClick={()=>setShowPush(v=>!v)}><Icon name="bell" size={16}/> Podešavanja push obaveštenja <span>{showPush?"−":"+"}</span></button>{showPush&&<PushSettings key={profile.id} userId={profile.id} />}</div>}
          <div className="ntOverview">
            <div><strong>{unreadCount}</strong><span>Nepročitano</span></div>
            <div><strong>{categoryCounts.action}</strong><span>Za pažnju</span></div><div><strong>{categoryCounts.agent}</strong><span>Marketplace</span></div>
            {unreadCount > 0 && <button type="button" onClick={markAllAsRead} disabled={markingAll}><Icon name="check" size={16}/> {markingAll ? "Označavanje..." : "Označi sve"}</button>}
          </div>
          {notifications.length > 0 && <div className="ntTabs" role="group" aria-label="Vrsta obaveštenja">
            {[["all","Sve",notifications.length],["unread","Nepročitano",categoryCounts.unread],["action","Za pažnju",categoryCounts.action],["agent","Marketplace",categoryCounts.agent],["bookings","Rezervacije",categoryCounts.bookings],["personal","Za mene",categoryCounts.personal],["applications","Prijave",categoryCounts.applications],["messages","Poruke",categoryCounts.messages],["interactions","Ostalo",categoryCounts.interactions]].map(([key,label,count])=><button key={key} type="button" className={filter===key?"active":""} onClick={()=>setFilter(key)} aria-pressed={filter===key}>{label}<span>{count}</span></button>)}
          </div>}
          {error && <div className="ntError" role="alert"><Icon name="alert" size={17}/><span>Nije moguće učitati obaveštenja.</span><button onClick={loadNotifications} type="button"><Localized text="Pokušaj ponovo" /></button></div>}
          {!profile?.id ? <div className="ntEmpty"><Icon name="user" size={27}/><h2><Localized text="Prijavi se" /></h2><p>Prijavi se da vidiš svoja obaveštenja.</p><Link to="/login"><Localized text="Prijavi se" /> <Icon name="arrowRight" size={16}/></Link></div>
          : notifications.length===0 ? <div className="ntEmpty"><Icon name="inbox" size={28}/><h2>Nema obaveštenja</h2><p>Kada stigne nova aktivnost, videćeš je ovde.</p></div>
          : filteredNotifications.length===0 ? <div className="ntEmpty"><Icon name="inbox" size={28}/><h2>Nema rezultata</h2><button onClick={()=>setFilter("all")} type="button">Prikaži sve</button></div>
          : <section className="ntList" aria-label="Lista obaveštenja">
            {visibleNotifications.map((notification,i)=>{
              const group=notificationDay(notification.created_at);
              return <React.Fragment key={notification.id}>{(i===0||group!==notificationDay(visibleNotifications[i-1].created_at))&&<h2 className="mf-notification-day">{group}</h2>}<NotificationCard notification={notification} onOpen={markAsRead} profile={profile}/></React.Fragment>;
            })}
            {hasMore && <button className="ntMore" type="button" onClick={()=>setVisibleCount(n=>n+8)}>Prikaži još <Icon name="arrowRight" size={16}/></button>}
          </section>}
        </div>
      </main>
    </>
  );
}

function NotificationsStyles() {
  return (
    <style>{`
      * { box-sizing: border-box; }
      body { margin: 0; background: #eef1e9; }
      button { font: inherit; }

      .notificationsPage,
      .statePage {
        min-height: 100vh;
        font-family: Inter, ui-sans-serif, system-ui, -apple-system,
          BlinkMacSystemFont, "Segoe UI", sans-serif;
        color: #20332a;
      }

      .notificationsPage {
        padding: 118px 28px 28px;
        background:
          radial-gradient(circle at 10% -2%, rgba(181, 220, 140, .22), transparent 28%),
          radial-gradient(circle at 96% 18%, rgba(49, 94, 65, .12), transparent 30%),
          linear-gradient(180deg, #f7f8f4 0%, #edf1e9 100%);
      }

      .notificationsPage a {
        color: inherit;
        text-decoration: none;
      }

      .hero {
        position: relative;
        isolation: isolate;
        width: min(1180px, 100%);
        min-height: 440px;
        margin: 0 auto;
        padding: 40px;
        overflow: hidden;
        border-radius: 36px;
        background:
          radial-gradient(circle at 80% 20%, rgba(191, 237, 128, .15), transparent 25%),
          linear-gradient(135deg, #0a2417 0%, #123b26 52%, #2b5e3f 100%);
        color: #fff;
        box-shadow: 0 34px 90px rgba(23, 54, 36, .18);
      }

      .hero::before {
        content: "";
        position: absolute;
        width: 520px;
        height: 520px;
        right: -180px;
        top: -200px;
        border-radius: 50%;
        border: 1px solid rgba(255,255,255,.08);
        box-shadow:
          0 0 0 80px rgba(255,255,255,.025),
          0 0 0 160px rgba(255,255,255,.015);
        z-index: -1;
      }

      .toolbar,
      .groupHeader,
      .notificationMeta,
      .notificationBottom {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
      }

      .heroContent {
        max-width: 780px;
        padding: 56px 0 42px;
      }

      .kicker {
        display: inline-flex;
        align-items: center;
        gap: 10px;
        padding: 9px 13px;
        border-radius: 999px;
        border: 1px solid rgba(255,255,255,.14);
        background: rgba(255,255,255,.07);
        color: rgba(255,255,255,.75);
        font-size: 9px;
        font-weight: 900;
        letter-spacing: .12em;
        text-transform: uppercase;
      }

      .kicker > span {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: #cef39a;
        box-shadow: 0 0 0 5px rgba(206,243,154,.12);
      }

      .hero h1 {
        margin: 24px 0 0;
        font-size: clamp(58px, 8vw, 98px);
        line-height: .88;
        letter-spacing: -.08em;
      }

      .heroContent p {
        max-width: 600px;
        margin: 24px 0 0;
        color: rgba(255,255,255,.62);
        font-size: 14px;
        line-height: 1.75;
      }

      .stats {
        display: grid;
        grid-template-columns: repeat(3, minmax(0,1fr));
        gap: 12px;
        margin-top: 8px;
        padding-top: 22px;
        border-top: 1px solid rgba(255,255,255,.11);
      }

      .stats article {
        padding: 14px 16px;
        border: 1px solid rgba(255,255,255,.09);
        border-radius: 18px;
        background: rgba(255,255,255,.055);
        backdrop-filter: blur(14px);
      }

      .stats strong,
      .stats span {
        display: block;
      }

      .stats strong {
        font-size: 25px;
        letter-spacing: -.04em;
      }

      .stats span {
        margin-top: 5px;
        color: rgba(255,255,255,.43);
        font-size: 8px;
        font-weight: 800;
        letter-spacing: .08em;
        text-transform: uppercase;
      }

      .content {
        width: min(1120px, 100%);
        margin: 0 auto;
      }

      .toolbar {
        align-items: flex-end;
        margin: 52px 0 22px;
      }

      .toolbarActions {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        flex-wrap: wrap;
        gap: 9px;
      }

      .sectionKicker {
        color: #769450;
        font-size: 9px;
        font-weight: 900;
        letter-spacing: .13em;
        text-transform: uppercase;
      }

      .toolbar h2,
      .infoSection h2 {
        margin: 9px 0 0;
        color: #21352b;
        font-size: clamp(34px, 5vw, 52px);
        line-height: .98;
        letter-spacing: -.06em;
      }

      .toolbar p {
        margin: 10px 0 0;
        color: #7e8b82;
        font-size: 10px;
      }

      .toolbarActions > button,
      .errorBox button {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        border: 1px solid #d5dfd1;
        background: rgba(255,255,255,.8);
        color: #4c6255;
        cursor: pointer;
        font-weight: 850;
      }

      .toolbarActions > button {
        min-height: 43px;
        padding: 0 15px;
        border-radius: 13px;
        font-size: 9px;
      }

      .toolbarActions > button:disabled {
        cursor: wait;
        opacity: .65;
      }

      .toolbarActions .markAllButton {
        border-color: #bfd2ae;
        background: #edf5e7;
        color: #4c6d39;
      }

      .filterBar {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
        margin: 0 0 24px;
        padding: 6px;
        width: fit-content;
        max-width: 100%;
        border: 1px solid #d9e2d6;
        border-radius: 15px;
        background: rgba(255,255,255,.62);
        box-shadow: 0 8px 24px rgba(31,51,38,.035);
      }

      .filterBar button {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        min-height: 38px;
        padding: 0 12px;
        border: 0;
        border-radius: 10px;
        background: transparent;
        color: #6f7d74;
        cursor: pointer;
        font-size: 9px;
        font-weight: 850;
      }

      .filterBar button span {
        display: grid;
        place-items: center;
        min-width: 21px;
        height: 21px;
        padding: 0 6px;
        border-radius: 999px;
        background: #e8eee5;
        color: #617068;
        font-size: 7px;
      }

      .filterBar button.active {
        background: #183b29;
        color: #fff;
        box-shadow: 0 8px 18px rgba(29,70,47,.14);
      }

      .filterBar button.active span {
        background: rgba(255,255,255,.12);
        color: #dff1cb;
      }

      .groups {
        display: grid;
        gap: 31px;
      }

      .group {
        display: grid;
        gap: 12px;
      }

      .groupHeader {
        padding: 0 4px;
      }

      .groupHeader > div {
        display: flex;
        align-items: center;
        gap: 9px;
      }

      .groupHeader > div > span {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #7d9c58;
        box-shadow: 0 0 0 5px rgba(125,156,88,.11);
      }

      .groupHeader h2 {
        margin: 0;
        color: #405548;
        font-size: 13px;
      }

      .groupHeader small {
        color: #929c95;
        font-size: 8px;
      }

      .list {
        display: grid;
        gap: 10px;
      }

      .notificationCard {
        position: relative;
        display: grid;
        grid-template-columns: auto minmax(0,1fr);
        gap: 14px;
        padding: 18px;
        border: 1px solid #dbe3d8;
        border-radius: 20px;
        background: rgba(255,255,255,.82);
        box-shadow: 0 10px 28px rgba(29,50,37,.035);
        transition: .2s ease;
      }

      .notificationCard.read {
        opacity: .76;
        background: rgba(250,251,249,.68);
        box-shadow: none;
      }

      .notificationCard.read:hover {
        opacity: 1;
      }

      .notificationCard.olderNotification {
        border-color: #e2e7e0;
      }

      .notificationCard.olderNotification.read {
        filter: saturate(.82);
      }

      a.notificationCard:hover {
        transform: translateY(-2px);
        background: white;
        border-color: #bdcbb8;
        box-shadow: 0 18px 40px rgba(29,50,37,.08);
      }

      .notificationCard.unread {
        border-color: #adc89a;
        background:
          linear-gradient(
            135deg,
            rgba(239,248,230,.99),
            rgba(255,255,255,.96)
          );
        box-shadow:
          0 14px 38px rgba(73, 110, 55, .11);
      }

      .notificationCard.unread::after {
        content: "";
        position: absolute;
        inset: 0 auto 0 0;
        width: 4px;
        border-radius: 20px 0 0 20px;
        background: linear-gradient(180deg, #91bd61, #2f6947);
      }

      .notificationIcon {
        display: grid;
        place-items: center;
        width: 49px;
        height: 49px;
        border-radius: 15px;
        background: #e9eee6;
        color: #66776c;
      }


      .notificationCard.adventureCard {
        overflow: hidden;
        border-color: rgba(97, 128, 71, .28);
        background:
          radial-gradient(circle at 100% 0%, rgba(202, 239, 158, .18), transparent 30%),
          rgba(255,255,255,.92);
      }

      .notificationCard.adventureCard::before {
        content: "";
        position: absolute;
        inset: 0 0 auto 0;
        height: 3px;
        background: linear-gradient(90deg, #b2dc7c, #2d6545);
      }

      .notificationCard.adventureCard.unread {
        border-color: rgba(107, 146, 77, .42);
        box-shadow:
          0 18px 44px rgba(48, 86, 58, .10),
          inset 0 1px 0 rgba(255,255,255,.8);
      }

      .notificationIcon.adventure {
        background:
          linear-gradient(145deg, #163f2b, #2d6a49);
        color: #d9f6ae;
        box-shadow: 0 10px 24px rgba(28, 73, 47, .22);
      }

      .notificationIcon.offer {
        background:
          linear-gradient(145deg, #f0f6e7, #dcebc9);
        color: #466c36;
      }

      .notificationIcon.success {
        background:
          linear-gradient(145deg, #e4f4e8, #d4ead9);
        color: #2f6c47;
      }

      .adventureHint {
        display: inline-flex !important;
        align-items: center;
        gap: 6px;
        color: #587148 !important;
        font-weight: 900 !important;
        letter-spacing: .02em;
      }

      .notificationIcon.green {
        background: #e8f0de;
        color: #5f7c43;
      }

      .notificationIcon.blue {
        background: #e7eef5;
        color: #4e7091;
      }

      .notificationIcon.purple {
        background: #eee9f7;
        color: #705b92;
      }

      .notificationIcon.gold {
        background: #f7f0dc;
        color: #96772f;
      }

      .notificationIcon.rose {
        background: #f7e9e9;
        color: #9d5656;
      }

      .notificationIcon.lime {
        background: #e8f2de;
        color: #608443;
      }

      .notificationBody {
        min-width: 0;
      }

      .metaLeft {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 7px;
      }

      .metaLeft > span {
        color: #789457;
        font-size: 8px;
        font-weight: 900;
        letter-spacing: .09em;
        text-transform: uppercase;
      }

      .metaLeft > em {
        padding: 4px 6px;
        border-radius: 999px;
        background: #dff0d2;
        color: #527640;
        font-style: normal;
        font-size: 6px;
        font-weight: 950;
        letter-spacing: .08em;
        text-transform: uppercase;
      }

      .notificationMeta small {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        color: #929c95;
        font-size: 8px;
      }

      .notificationBody h3 {
        margin: 7px 0 0;
        color: #304538;
        font-size: 17px;
        line-height: 1.25;
        letter-spacing: -.025em;
      }

      .notificationBody p {
        margin: 7px 0 0;
        color: #77837b;
        font-size: 12px;
        line-height: 1.65;
      }

      .notificationBottom {
        margin-top: 13px;
        padding-top: 11px;
        border-top: 1px solid #e5e9e3;
      }

      .notificationBottom > small {
        color: #9aa29c;
        font-size: 7px;
      }

      .notificationBottomRight {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        justify-content: flex-end;
        gap: 8px;
      }

      .readState {
        display: inline-flex;
        align-items: center;
        min-height: 23px;
        padding: 0 8px;
        border-radius: 999px;
        font-size: 6px;
        font-weight: 900;
        letter-spacing: .06em;
        text-transform: uppercase;
      }

      .readState.isUnread {
        background: #e1f0d6;
        color: #53753f;
      }

      .readState.isRead {
        background: #edf0ec;
        color: #89938d;
      }

      .detailAction {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        color: #48604f;
        font-size: 8px;
        font-weight: 850;
      }

      .unreadDot {
        position: absolute;
        top: 17px;
        right: 17px;
        width: 9px;
        height: 9px;
        border: 2px solid white;
        border-radius: 50%;
        background: #79a250;
        box-shadow:
          0 0 0 4px rgba(121,162,80,.1);
      }

      .errorBox {
        display: grid;
        grid-template-columns:
          auto minmax(0,1fr) auto;
        align-items: center;
        gap: 11px;
        margin-bottom: 18px;
        padding: 14px;
        border: 1px solid #efc7c2;
        border-radius: 16px;
        background: #fff0ee;
        color: #963f35;
      }

      .errorBox > span {
        display: grid;
        place-items: center;
        width: 34px;
        height: 34px;
        border-radius: 10px;
        background: #f8d7d3;
      }

      .errorBox p {
        margin: 0;
        font-size: 10px;
      }

      .errorBox button {
        border: 0;
        background: transparent;
        color: inherit;
        font-size: 9px;
      }

      .emptyState {
        display: grid;
        place-items: center;
        padding: 76px 25px;
        border: 1px dashed #cad6c6;
        border-radius: 26px;
        background: rgba(255,255,255,.58);
        text-align: center;
      }

      .emptyState > span {
        display: grid;
        place-items: center;
        width: 68px;
        height: 68px;
        border-radius: 21px;
        background: #e7f0dc;
        color: #608047;
      }

      .emptyState h3 {
        margin: 19px 0 0;
        color: #34483b;
        font-size: 21px;
        letter-spacing: -.03em;
      }

      .emptyState p {
        max-width: 520px;
        margin: 10px auto 0;
        color: #869188;
        font-size: 11px;
        line-height: 1.65;
      }

      .compactEmpty {
        padding: 48px 24px;
      }

      .resetFilterButton {
        margin-top: 18px;
        padding: 11px 14px;
        border: 1px solid #d5dfd1;
        border-radius: 11px;
        background: #183a27;
        color: white;
        cursor: pointer;
        font-size: 9px;
        font-weight: 850;
      }

      .emptyState a {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        margin-top: 20px;
        padding: 12px 15px;
        border-radius: 12px;
        background: #183a27;
        color: white !important;
        font-size: 10px;
        font-weight: 850;
      }

      .infoSection {
        display: grid;
        grid-template-columns:
          minmax(0,.8fr)
          minmax(480px,1.2fr);
        gap: 34px;
        margin-top: 48px;
        padding: 34px;
        border: 1px solid #dbe3d8;
        border-radius: 29px;
        background: rgba(255,255,255,.68);
        box-shadow:
          0 16px 42px rgba(31,51,38,.05);
      }

      .infoSection > div:first-child p {
        margin: 15px 0 0;
        color: #7d8981;
        font-size: 11px;
        line-height: 1.7;
      }

      .benefits {
        display: grid;
        gap: 10px;
      }

      .benefits article {
        display: flex;
        gap: 12px;
        padding: 14px;
        border: 1px solid #dde4da;
        border-radius: 16px;
        background: #f8faf6;
      }

      .benefits article > span {
        display: grid;
        place-items: center;
        flex: 0 0 auto;
        width: 41px;
        height: 41px;
        border-radius: 13px;
        background: #e7f0dc;
        color: #5e7b43;
      }

      .benefits strong,
      .benefits small {
        display: block;
      }

      .benefits strong {
        color: #3c5143;
        font-size: 10px;
      }

      .benefits small {
        margin-top: 4px;
        color: #89938c;
        font-size: 8px;
        line-height: 1.5;
      }

      .statePage {
        display: grid;
        place-items: center;
        padding: 118px 24px 24px;
        background:
          radial-gradient(circle at top left, rgba(166,203,126,.18), transparent 30%),
          #eef1e9;
      }

      .stateCard {
        display: grid;
        place-items: center;
        width: min(500px,100%);
        padding: 50px 30px;
        border: 1px solid #dce3d9;
        border-radius: 28px;
        background: rgba(255,255,255,.83);
        text-align: center;
        box-shadow:
          0 20px 60px rgba(28,48,35,.08);
      }

      .loader {
        width: 38px;
        height: 38px;
        border: 3px solid #dce5d7;
        border-top-color: #52783c;
        border-radius: 50%;
        animation: spin .8s linear infinite;
      }

      @keyframes spin {
        to {
          transform: rotate(360deg);
        }
      }

      .stateCard h1 {
        margin: 18px 0 0;
        font-size: 28px;
        letter-spacing: -.04em;
      }

      .stateCard p {
        margin: 9px 0 0;
        color: #7e8981;
        font-size: 11px;
      }

      @media (max-width: 900px) {
        .infoSection {
          grid-template-columns: 1fr;
        }
      }

      @media (max-width: 700px) {
        .notificationsPage {
          padding: 84px 0 64px;
        }

        .statePage {
          padding-top: 84px;
        }

        .hero {
          min-height: 470px;
          padding: 24px;
          border-radius: 0 0 32px 32px;
        }

        .content {
          padding: 0 18px;
        }

        .toolbar {
          align-items: flex-start;
          flex-direction: column;
        }

        .toolbarActions {
          width: 100%;
          justify-content: flex-start;
        }

        .filterBar {
          width: 100%;
        }

        .filterBar button {
          flex: 1;
          justify-content: center;
        }

        .stats {
          grid-template-columns: 1fr;
        }

        .infoSection {
          padding: 24px;
        }
      }

      @media (max-width: 480px) {
        .hero {
          padding: 19px;
        }

        .hero h1 {
          font-size: 49px;
        }

        .toolbarActions {
          align-items: stretch;
          flex-direction: column;
        }

        .toolbarActions > button {
          justify-content: center;
          width: 100%;
        }

        .notificationCard {
          grid-template-columns:
            auto minmax(0,1fr);
          padding: 15px;
        }

        .notificationMeta,
        .notificationBottom {
          align-items: flex-start;
          flex-direction: column;
        }

        .notificationBottomRight {
          width: 100%;
          justify-content: space-between;
        }
      }

      @media (max-width: 370px) {
        .content {
          padding: 0 13px;
        }

        .notificationCard {
          grid-template-columns: 1fr;
        }
      }


      /* =========================================================
         NOTIFICATIONS — PREMIUM READABLE INBOX V5
         Bigger typography, natural cards, zero page scroll.
         ========================================================= */

      html,
      body {
        overflow: hidden;
      }

      .notificationsPage {
        height: 100svh;
        min-height: 100svh;
        overflow: hidden;
        padding: 64px 12px 12px;
        display: grid;
        grid-template-rows: auto minmax(0, 1fr);
        gap: 10px;
        background:
          radial-gradient(circle at 10% -4%, rgba(176, 214, 139, .14), transparent 25%),
          radial-gradient(circle at 96% 16%, rgba(33, 79, 53, .06), transparent 30%),
          linear-gradient(180deg, #f8faf6 0%, #eef2eb 100%);
      }

      .hero {
        width: min(1180px, 100%);
        min-height: 0;
        height: auto;
        margin: 0 auto;
        padding: 18px 20px;
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        align-items: center;
        gap: 20px;
        overflow: hidden;
        border-radius: 22px;
        background:
          radial-gradient(circle at 86% 5%, rgba(204, 239, 165, .12), transparent 26%),
          linear-gradient(135deg, #0b2518 0%, #123a27 55%, #28583e 100%);
        color: #fff;
        box-shadow:
          0 18px 42px rgba(24, 55, 37, .15),
          inset 0 1px 0 rgba(255,255,255,.04);
      }

      .hero::before {
        display: none;
      }

      .heroContent {
        min-width: 0;
        max-width: 700px;
        padding: 0;
      }

      .kicker {
        gap: 7px;
        padding: 6px 9px;
        border-color: rgba(255,255,255,.13);
        background: rgba(255,255,255,.06);
        font-size: 8px;
        letter-spacing: .11em;
      }

      .kicker > span {
        width: 6px;
        height: 6px;
        box-shadow: 0 0 0 4px rgba(206,243,154,.09);
      }

      .hero h1 {
        margin: 8px 0 0;
        font-size: clamp(34px, 4.8vw, 52px);
        line-height: .94;
        letter-spacing: -.055em;
      }

      .hero h1 br {
        display: none;
      }

      .heroContent p {
        max-width: 610px;
        margin: 8px 0 0;
        color: rgba(255,255,255,.60);
        font-size: 10px;
        line-height: 1.45;
      }

      .stats {
        display: grid;
        grid-template-columns: repeat(3, 104px);
        gap: 7px;
        margin: 0;
        padding: 0;
        border: 0;
      }

      .stats article {
        min-width: 0;
        padding: 10px 11px;
        border: 1px solid rgba(255,255,255,.10);
        border-radius: 13px;
        background: rgba(255,255,255,.055);
        backdrop-filter: blur(12px);
      }

      .stats strong {
        overflow: hidden;
        color: #fff;
        font-size: 19px;
        line-height: 1;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .stats span {
        margin-top: 5px;
        color: rgba(255,255,255,.44);
        font-size: 6px;
        letter-spacing: .05em;
      }

      .content {
        position: relative;
        width: min(1180px, 100%);
        min-height: 0;
        height: 100%;
        margin: 0 auto;
        display: flex;
        flex-direction: column;
        gap: 7px;
        overflow: hidden;
      }

      .toolbar {
        flex: 0 0 auto;
        min-height: 48px;
        margin: 0;
        padding: 7px 9px;
        align-items: center;
        border: 1px solid #dbe4d7;
        border-radius: 14px;
        background: rgba(255,255,255,.75);
        box-shadow: 0 7px 20px rgba(31,51,38,.035);
      }

      .sectionKicker {
        font-size: 7px;
      }

      .toolbar h2 {
        margin-top: 2px;
        font-size: 19px;
        letter-spacing: -.04em;
      }

      .toolbar p {
        display: none;
      }

      .toolbarActions {
        gap: 6px;
      }

      .toolbarActions > button {
        min-height: 34px;
        padding: 0 11px;
        border-radius: 10px;
        font-size: 8px;
      }

      .toolbarActions > button svg {
        width: 14px;
        height: 14px;
      }

      .filterBar {
        flex: 0 0 auto;
        width: 100%;
        max-width: none;
        min-height: 43px;
        margin: 0;
        padding: 4px;
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 5px;
        border: 1px solid #dce4d9;
        border-radius: 13px;
        background: rgba(255,255,255,.70);
        box-shadow: 0 6px 18px rgba(31,51,38,.025);
      }

      .filterBar button {
        justify-content: center;
        min-width: 0;
        min-height: 34px;
        padding: 0 10px;
        gap: 7px;
        border-radius: 10px;
        font-size: 8px;
      }

      .filterBar button span {
        min-width: 20px;
        height: 20px;
        padding: 0 5px;
        font-size: 7px;
      }

      .filterBar button.active {
        background: linear-gradient(135deg, #123824, #1d5135);
        box-shadow: 0 6px 14px rgba(29,70,47,.11);
      }

      .notificationViewport {
        flex: 1 1 auto;
        min-height: 0;
        display: flex;
        flex-direction: column;
        gap: 7px;
        overflow: hidden;
      }

      .notificationGrid {
        flex: 0 0 auto;
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        align-content: start;
        gap: 8px;
      }

      .notificationCard {
        position: relative;
        min-width: 0;
        height: auto;
        min-height: 108px;
        max-height: 118px;
        overflow: hidden;
        display: grid;
        grid-template-columns: 44px minmax(0,1fr);
        align-items: start;
        gap: 11px;
        padding: 12px 13px;
        border: 1px solid #dce5d9;
        border-radius: 16px;
        background: rgba(255,255,255,.90);
        box-shadow: 0 8px 22px rgba(29,50,37,.04);
        transition:
          transform .18s ease,
          border-color .18s ease,
          box-shadow .18s ease,
          background .18s ease;
      }

      .notificationCard.read {
        opacity: .94;
        background: rgba(255,255,255,.78);
      }

      a.notificationCard:hover {
        transform: translateY(-1px);
        border-color: #bdcdb8;
        background: #fff;
        box-shadow: 0 12px 28px rgba(29,50,37,.06);
      }

      .notificationCard.unread {
        border-color: #b6ccaa;
        background:
          linear-gradient(135deg, rgba(244,250,238,.99), rgba(255,255,255,.98));
        box-shadow: 0 9px 24px rgba(70,104,54,.08);
      }

      .notificationCard.unread::after {
        width: 3px;
        border-radius: 16px 0 0 16px;
        background: linear-gradient(180deg, #9ac768, #376f4b);
      }

      .notificationCard.adventureCard {
        border-color: rgba(95,130,72,.25);
        background:
          radial-gradient(circle at 100% 0%, rgba(206,239,165,.11), transparent 33%),
          rgba(255,255,255,.92);
      }

      .notificationCard.adventureCard::before {
        height: 2px;
        background: linear-gradient(90deg, #b4dc80, #326b49, transparent 76%);
      }

      .notificationIcon {
        width: 44px;
        height: 44px;
        border-radius: 13px;
      }

      .notificationIcon svg {
        width: 19px;
        height: 19px;
      }

      .notificationIcon.adventure {
        box-shadow: 0 8px 18px rgba(28,73,47,.15);
      }

      .notificationBody {
        min-width: 0;
      }

      .notificationMeta {
        gap: 7px;
      }

      .metaLeft {
        min-width: 0;
        gap: 5px;
      }

      .metaLeft > span {
        overflow: hidden;
        max-width: 220px;
        color: #6f8e51;
        font-size: 7px;
        letter-spacing: .08em;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .metaLeft > em {
        padding: 3px 6px;
        font-size: 6px;
      }

      .notificationMeta small {
        flex: 0 0 auto;
        gap: 4px;
        color: #919b94;
        font-size: 7px;
      }

      .notificationMeta small svg {
        width: 11px;
        height: 11px;
      }

      .notificationBody h3 {
        margin: 5px 0 0;
        overflow: hidden;
        color: #2f4337;
        font-size: 14px;
        line-height: 1.16;
        letter-spacing: -.02em;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .notificationBody p {
        display: -webkit-box;
        margin: 5px 0 0;
        overflow: hidden;
        -webkit-line-clamp: 1;
        -webkit-box-orient: vertical;
        color: #737f77;
        font-size: 9px;
        line-height: 1.35;
      }

      .notificationBottom {
        margin-top: 7px;
        padding-top: 7px;
        gap: 6px;
        border-top-color: #e8ece6;
      }

      .notificationBottom > small {
        display: none;
      }

      .notificationBottomRight {
        width: 100%;
        justify-content: flex-start;
        gap: 6px;
      }

      .readState {
        min-height: 21px;
        padding: 0 7px;
        font-size: 6px;
      }

      .detailAction {
        margin-left: auto;
        gap: 5px;
        color: #425b4a;
        font-size: 7px;
      }

      .detailAction svg {
        width: 12px;
        height: 12px;
      }

      .unreadDot {
        top: 9px;
        right: 9px;
        width: 7px;
        height: 7px;
        border-width: 1px;
        box-shadow: 0 0 0 3px rgba(121,162,80,.07);
      }

      .paginationBar {
        flex: 0 0 auto;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        min-height: 34px;
        padding: 1px 0;
      }

      .paginationBar button {
        min-height: 29px;
        padding: 0 11px;
        border: 1px solid #d5ded2;
        border-radius: 9px;
        background: rgba(255,255,255,.84);
        color: #4d6054;
        cursor: pointer;
        font-size: 7px;
        font-weight: 850;
      }

      .paginationBar button:disabled {
        opacity: .35;
        cursor: default;
      }

      .paginationBar span {
        min-width: 48px;
        color: #758078;
        text-align: center;
        font-size: 7px;
        font-weight: 850;
      }

      .infoSection {
        display: none !important;
      }

      .emptyState {
        flex: 1 1 auto;
        min-height: 0;
        padding: 30px 20px;
        border-radius: 18px;
      }

      .emptyState > span {
        width: 52px;
        height: 52px;
        border-radius: 15px;
      }

      .emptyState h3 {
        margin-top: 10px;
        font-size: 18px;
      }

      .emptyState p {
        margin-top: 6px;
        font-size: 10px;
      }

      .emptyState a,
      .resetFilterButton {
        margin-top: 11px;
        padding: 9px 12px;
        font-size: 8px;
      }

      .errorBox {
        position: absolute;
        z-index: 8;
        top: 0;
        right: 0;
        max-width: 430px;
        margin: 0;
        padding: 10px;
        border-radius: 12px;
        box-shadow: 0 8px 22px rgba(81,35,31,.08);
      }

      .statePage {
        height: 100svh;
        min-height: 100svh;
        overflow: hidden;
        padding: 64px 12px 12px;
      }

      .stateCard {
        width: min(440px,100%);
        padding: 30px 22px;
        border-radius: 20px;
      }

      @media (max-width: 760px) {
        .notificationsPage {
          padding: 58px 8px 8px;
          gap: 7px;
        }

        .hero {
          padding: 13px 14px;
          gap: 10px;
          border-radius: 17px;
        }

        .heroContent {
          max-width: none;
        }

        .kicker {
          padding: 5px 7px;
          font-size: 7px;
        }

        .hero h1 {
          margin-top: 6px;
          font-size: clamp(28px, 7.8vw, 34px);
        }

        .heroContent p {
          display: none;
        }

        .stats {
          grid-template-columns: repeat(3, 68px);
          gap: 5px;
        }

        .stats article {
          padding: 8px 7px;
          border-radius: 10px;
        }

        .stats strong {
          font-size: 15px;
        }

        .stats span {
          margin-top: 3px;
          font-size: 5px;
        }

        .toolbar {
          min-height: 44px;
          padding: 5px 6px;
          border-radius: 11px;
        }

        .toolbar .sectionKicker {
          display: none;
        }

        .toolbar h2 {
          margin: 0;
          font-size: 15px;
        }

        .toolbarActions > button {
          min-height: 31px;
          padding: 0 9px;
          font-size: 7px;
        }

        .filterBar {
          min-height: 40px;
          padding: 4px;
        }

        .filterBar button {
          min-height: 31px;
          padding: 0 6px;
          font-size: 7px;
        }

        .filterBar button span {
          min-width: 18px;
          height: 18px;
          font-size: 6px;
        }

        .notificationGrid {
          grid-template-columns: 1fr;
          gap: 6px;
        }

        .notificationCard {
          min-height: 104px;
          max-height: 112px;
          grid-template-columns: 42px minmax(0,1fr);
          gap: 10px;
          padding: 10px 11px;
          border-radius: 14px;
        }

        .notificationIcon {
          width: 42px;
          height: 42px;
          border-radius: 12px;
        }

        .notificationIcon svg {
          width: 18px;
          height: 18px;
        }

        .metaLeft > span {
          max-width: 170px;
          font-size: 8px;
        }

        .metaLeft > em {
          padding: 3px 5px;
          font-size: 6px;
        }

        .notificationMeta small {
          font-size: 8px;
        }

        .notificationBody h3 {
          margin-top: 5px;
          font-size: 15px;
        }

        .notificationBody p {
          margin-top: 4px;
          font-size: 10px;
        }

        .notificationBottom {
          margin-top: 6px;
          padding-top: 6px;
        }

        .readState {
          min-height: 21px;
          font-size: 7px;
        }

        .detailAction {
          font-size: 8px;
        }

        .paginationBar {
          min-height: 32px;
        }

        .paginationBar button {
          min-height: 27px;
          padding: 0 10px;
          font-size: 7px;
        }

        .paginationBar span {
          font-size: 7px;
        }
      }

      @media (max-width: 480px) {
        .notificationsPage {
          padding: 58px 7px 7px;
        }

        .hero {
          padding: 12px;
          grid-template-columns: minmax(0,1fr) auto;
        }

        .kicker {
          font-size: 6.5px;
        }

        .hero h1 {
          font-size: 29px;
        }

        .stats {
          grid-template-columns: repeat(3, 60px);
        }

        .stats article {
          padding: 7px 6px;
        }

        .stats strong {
          font-size: 14px;
        }

        .stats span {
          font-size: 4.5px;
        }

        .toolbar {
          min-height: 42px;
        }

        .toolbar h2 {
          font-size: 14px;
        }

        .toolbarActions {
          gap: 4px;
        }

        .toolbarActions > button {
          min-height: 29px;
          padding: 0 8px;
          font-size: 6.5px;
        }

        .filterBar {
          min-height: 38px;
        }

        .filterBar button {
          min-height: 29px;
          padding: 0 5px;
          gap: 5px;
          font-size: 6.5px;
        }

        .filterBar button span {
          min-width: 17px;
          height: 17px;
          font-size: 5.5px;
        }

        .notificationCard {
          min-height: 102px;
          max-height: 110px;
          grid-template-columns: 41px minmax(0,1fr);
          padding: 10px;
        }

        .notificationIcon {
          width: 41px;
          height: 41px;
        }

        .metaLeft > span {
          max-width: 145px;
          font-size: 7.5px;
        }

        .notificationMeta small {
          font-size: 7.5px;
        }

        .notificationBody h3 {
          font-size: 14.5px;
        }

        .notificationBody p {
          font-size: 9.5px;
        }

        .readState {
          min-height: 20px;
          font-size: 6.5px;
        }

        .detailAction {
          font-size: 7.5px;
        }
      }

      @media (prefers-reduced-motion: reduce) {
        *,
        *::before,
        *::after {
          animation: none !important;
          transition: none !important;
          scroll-behavior: auto !important;
        }
      }

      /* =========================================================
         NOTIFICATIONS — COMMAND CENTER V6
         Premium, compact, readable, action-first.
         ========================================================= */

      html,
      body {
        overflow-x: hidden;
        overflow-y: auto;
      }

      .notificationsPage {
        height: auto;
        min-height: 100svh;
        overflow: visible;
        padding: 72px 14px 30px;
        display: block;
      }

      .hero {
        min-height: 0;
        height: auto;
        padding: 18px 20px;
        border-radius: 20px;
        grid-template-columns: minmax(0, 1fr) auto;
        gap: 18px;
      }

      .heroContent {
        padding: 0;
      }

      .hero h1 {
        margin: 7px 0 0;
        font-size: clamp(36px, 4.2vw, 56px);
        line-height: .95;
        letter-spacing: -.055em;
      }

      .heroContent p {
        display: block;
        margin: 8px 0 0;
        max-width: 560px;
        font-size: 11px;
        line-height: 1.5;
      }

      .stats {
        grid-template-columns: repeat(3, minmax(92px, 108px));
      }

      .stats span {
        font-size: 8px;
        letter-spacing: .06em;
      }

      .content {
        width: min(1180px, 100%);
        height: auto;
        overflow: visible;
        margin: 10px auto 0;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .toolbar {
        min-height: 54px;
        padding: 8px 10px;
      }

      .sectionKicker {
        font-size: 9px;
      }

      .toolbar h2 {
        margin-top: 3px;
        font-size: clamp(20px, 2.5vw, 28px);
      }

      .toolbar p {
        display: block;
        margin-top: 4px;
        font-size: 10px;
      }

      .toolbarActions > button {
        min-height: 36px;
        padding: 0 12px;
        font-size: 10px;
      }

      .filterBar {
        display: flex;
        grid-template-columns: none;
        width: 100%;
        min-height: 45px;
        padding: 5px;
        overflow-x: auto;
        overflow-y: hidden;
        flex-wrap: nowrap;
        scrollbar-width: none;
        scroll-snap-type: x proximity;
      }

      .filterBar::-webkit-scrollbar {
        display: none;
      }

      .filterBar button {
        flex: 0 0 auto;
        min-height: 34px;
        padding: 0 12px;
        font-size: 10px;
        scroll-snap-align: start;
        white-space: nowrap;
      }

      .filterBar button span {
        min-width: 22px;
        height: 22px;
        font-size: 8px;
      }

      .notificationViewport {
        overflow: visible;
      }

      .notificationGrid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 9px;
      }

      .notificationCard {
        min-height: 128px;
        max-height: none;
        padding: 13px 14px;
        grid-template-columns: 46px minmax(0,1fr);
        gap: 12px;
        overflow: hidden;
        border-radius: 16px;
      }

      .notificationCard.priority-action.unread {
        border-color: rgba(139, 170, 91, .65);
        box-shadow:
          0 12px 28px rgba(66, 103, 53, .10),
          inset 0 1px 0 rgba(255,255,255,.9);
      }

      .notificationCard.priority-status {
        background:
          linear-gradient(135deg, rgba(250,252,248,.98), rgba(255,255,255,.98));
      }

      .notificationIcon {
        width: 46px;
        height: 46px;
        border-radius: 13px;
      }

      .notificationIcon.danger {
        background: #fae8e6;
        color: #a4473f;
      }

      .metaLeft {
        gap: 5px;
      }

      .metaLeft > span {
        max-width: 190px;
        font-size: 9px;
      }

      .metaLeft > em {
        padding: 3px 6px;
        font-size: 7px;
      }

      .priorityBadge {
        display: inline-flex;
        align-items: center;
        min-height: 18px;
        padding: 0 6px;
        border-radius: 999px;
        font-size: 7px;
        font-weight: 900;
        letter-spacing: .05em;
        text-transform: uppercase;
      }

      .priorityBadge.action {
        background: #173e29;
        color: #dff2bf;
      }

      .priorityBadge.status {
        background: #e9eee8;
        color: #617067;
      }

      .notificationMeta small {
        font-size: 9px;
      }

      .notificationBody h3 {
        margin-top: 6px;
        font-size: 16px;
        line-height: 1.2;
      }

      .notificationBody p {
        margin-top: 5px;
        -webkit-line-clamp: 2;
        font-size: 11px;
        line-height: 1.45;
      }

      .notificationBottom {
        margin-top: 9px;
        padding-top: 8px;
      }

      .readState {
        min-height: 22px;
        padding: 0 8px;
        font-size: 7.5px;
      }

      .detailAction {
        font-size: 9px;
      }

      .loadMoreBar {
        display: flex;
        justify-content: center;
        padding: 8px 0 2px;
      }

      .loadMoreBar button {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        min-height: 38px;
        padding: 0 14px;
        border: 1px solid #d3ded0;
        border-radius: 11px;
        background: rgba(255,255,255,.86);
        color: #3e5748;
        cursor: pointer;
        font-size: 10px;
        font-weight: 900;
        box-shadow: 0 7px 20px rgba(31,51,38,.04);
      }

      .loadMoreBar button:hover {
        border-color: #b9cab4;
        background: #fff;
      }

      .loadMoreBar button span {
        color: #839087;
        font-size: 8px;
        font-weight: 800;
      }

      .paginationBar,
      .infoSection {
        display: none !important;
      }

      @media (max-width: 760px) {
        .notificationsPage {
          padding: 62px 8px 22px;
        }

        .hero {
          padding: 13px 14px;
          grid-template-columns: minmax(0, 1fr) auto;
          gap: 10px;
          border-radius: 17px;
        }

        .hero h1 {
          font-size: clamp(29px, 8vw, 36px);
        }

        .heroContent p {
          display: none;
        }

        .stats {
          grid-template-columns: repeat(3, 66px);
          gap: 5px;
        }

        .stats span {
          font-size: 6px;
        }

        .content {
          margin-top: 7px;
        }

        .toolbar {
          min-height: 46px;
          padding: 6px 7px;
          flex-direction: row;
          align-items: center;
        }

        .toolbar .sectionKicker,
        .toolbar p {
          display: none;
        }

        .toolbar h2 {
          margin: 0;
          font-size: 16px;
        }

        .toolbarActions {
          width: auto;
          margin-left: auto;
          flex-direction: row;
          align-items: center;
        }

        .toolbarActions > button {
          width: auto;
          min-height: 32px;
          padding: 0 9px;
          font-size: 8px;
        }

        .filterBar {
          width: 100%;
        }

        .filterBar button {
          flex: 0 0 auto;
          min-height: 32px;
          padding: 0 9px;
          font-size: 9px;
        }

        .notificationGrid {
          grid-template-columns: 1fr;
          gap: 7px;
        }

        .notificationCard {
          min-height: 118px;
          grid-template-columns: 43px minmax(0,1fr);
          padding: 11px 12px;
          gap: 10px;
        }

        .notificationIcon {
          width: 43px;
          height: 43px;
        }

        .metaLeft > span {
          max-width: 145px;
          font-size: 8.5px;
        }

        .notificationMeta small {
          font-size: 8.5px;
        }

        .notificationBody h3 {
          font-size: 15px;
        }

        .notificationBody p {
          font-size: 10.5px;
        }

        .readState {
          font-size: 7px;
        }

        .detailAction {
          font-size: 8.5px;
        }
      }

      @media (max-width: 480px) {
        .hero {
          grid-template-columns: minmax(0,1fr);
        }

        .stats {
          grid-template-columns: repeat(3, minmax(0,1fr));
          width: 100%;
        }

        .stats article {
          padding: 7px 8px;
        }

        .stats strong {
          font-size: 15px;
        }

        .stats span {
          font-size: 6px;
        }

        .toolbarActions .markAllButton {
          padding: 0 8px;
        }

        .notificationMeta {
          flex-direction: row;
          align-items: center;
        }

        .notificationBottom {
          flex-direction: row;
          align-items: center;
        }

        .notificationBottomRight {
          justify-content: flex-start;
        }

        .detailAction {
          margin-left: auto;
        }
      }

    
/* Premium mobile */
@media(max-width:700px){.notificationCard{border-radius:15px!important;box-shadow:none!important}.notificationBody{min-width:0!important}.notificationBody p{overflow-wrap:anywhere}.notificationMeta,.notificationBottom{flex-wrap:wrap!important;gap:7px!important}}

      /* MeetOutdoors final compact notification UI: fully scoped */
      .notificationsPage.ntFinal{background:#f7f8f5!important;min-height:100vh;padding:96px 16px 64px!important;color:#1e3b2d;font-family:Inter,system-ui,-apple-system,sans-serif}
      .ntFinal *{box-sizing:border-box}.ntFinal .ntShell{width:100%;max-width:850px;margin:0 auto}
      .ntFinal .ntHeader{display:flex;justify-content:space-between;align-items:center;gap:14px;margin-bottom:19px}
      .ntFinal .ntEyebrow{font-size:10px;letter-spacing:.17em;font-weight:800;color:#7c9980}
      .ntFinal .ntHeader h1{font-size:clamp(28px,4vw,37px);line-height:1.13;letter-spacing:-.05em;margin:7px 0;font-weight:800;color:#1e3b2d}
      .ntFinal .ntHeader p{font-size:13px;color:#748176;margin:0}
      .ntFinal .ntRefresh{border:1px solid #e2e9e0;background:white;color:#2b503b;width:43px;height:43px;border-radius:13px;display:grid;place-items:center;cursor:pointer;flex-shrink:0}
      .ntFinal .ntOverview{display:flex;gap:9px;align-items:stretch;margin-bottom:17px}
      .ntFinal .ntOverview>div{background:#fff;border:1px solid #e5ebe3;border-radius:14px;padding:13px 17px;min-width:110px;display:flex;flex-direction:column;gap:3px}
      .ntFinal .ntOverview strong{font-size:23px;letter-spacing:-.05em;line-height:1.1}.ntFinal .ntOverview span{font-size:11px;color:#718175}
      .ntFinal .ntOverview>button{margin-left:auto;align-self:center;background:#e8f0e8;border:0;border-radius:11px;padding:11px 13px;color:#2a5b3c;font-weight:750;font-size:12px;display:flex;align-items:center;gap:6px;cursor:pointer}
      .ntFinal .ntTabs{display:flex;gap:7px;overflow-x:auto;scrollbar-width:none;padding:0 0 14px;margin:0 0 4px}.ntFinal .ntTabs::-webkit-scrollbar{display:none}
      .ntFinal .ntTabs button{border:1px solid #e4eae1;background:#fff;border-radius:100px;padding:9px 12px;color:#617165;font-size:12px;font-weight:750;white-space:nowrap;display:flex;align-items:center;gap:7px;cursor:pointer}
      .ntFinal .ntTabs button.active{background:#173f2d;color:#fff;border-color:#173f2d}.ntFinal .ntTabs button span{font-size:10px;opacity:.75}
      .ntFinal .ntList{display:flex;flex-direction:column;gap:9px}
      .ntFinal .notificationCard{width:100%;max-width:100%;border:1px solid #e5ebe3!important;background:#fff!important;border-radius:16px!important;box-shadow:none!important;margin:0!important;overflow:hidden}
      .ntFinal .notificationBody{min-width:0!important}.ntFinal .notificationBody p{overflow-wrap:anywhere}
      .ntFinal .notificationGrid{display:block!important}.ntFinal .notificationMeta,.ntFinal .notificationBottom{flex-wrap:wrap!important;gap:7px!important}
      .ntFinal .ntMore{margin:8px auto 0;display:flex;align-items:center;gap:8px;border:1px solid #e4eae1;background:#fff;color:#1e3b2d;border-radius:12px;padding:12px 18px;font-size:12px;font-weight:750;cursor:pointer}
      .ntFinal .ntEmpty{background:#fff;border:1px solid #e5ebe3;border-radius:18px;padding:45px 18px;text-align:center;display:flex;flex-direction:column;align-items:center;gap:10px;color:#6d8071}
      .ntFinal .ntEmpty h2{font-size:19px;color:#1e3b2d;margin:0}.ntFinal .ntEmpty p{font-size:13px;margin:0}.ntFinal .ntEmpty a,.ntFinal .ntEmpty button{margin-top:8px;border:0;background:#173f2d;color:#fff;text-decoration:none;border-radius:11px;padding:11px 16px;display:flex;gap:7px;align-items:center;font-weight:700;font-size:12px}
      .ntFinal .ntError{display:flex;align-items:center;gap:8px;padding:12px;border-radius:12px;background:#fff2ed;color:#984638;font-size:12px;margin-bottom:12px}.ntFinal .ntError button{margin-left:auto;border:0;background:transparent;color:inherit;font-weight:750;cursor:pointer}
      @media(max-width:680px){.notificationsPage.ntFinal{padding:82px 12px 42px!important}.ntFinal .ntHeader h1{font-size:29px}.ntFinal .ntHeader p{font-size:12px}.ntFinal .ntOverview>div{padding:11px 12px;min-width:90px}.ntFinal .ntOverview strong{font-size:22px}.ntFinal .ntOverview>button{padding:9px;font-size:11px}.ntFinal .notificationCard{padding:13px!important}.ntFinal .notificationBody h3{font-size:14px!important}.ntFinal .notificationBody p{font-size:12px!important}.ntFinal .ntTabs{margin-right:-12px;padding-right:12px}}
`}</style>
  );
}
