const eventGrid = document.querySelector("#eventGrid");
const eventCount = document.querySelector("#eventCount");
const searchInput = document.querySelector("#searchInput");
const teamFilter = document.querySelector("#teamFilter");
const categoryFilters = document.querySelector("#categoryFilters");
const eventModal = document.querySelector("#eventModal");
const authModal = document.querySelector("#authModal");
const eventForm = document.querySelector("#eventForm");
const authForm = document.querySelector("#authForm");
const formError = document.querySelector("#formError");
const authError = document.querySelector("#authError");
const toast = document.querySelector("#toast");
const config = window.GATHER_CONFIG || {};

let db;
let currentUser = null;
let joinedEvents = new Set();
let activeCategory = "All";
let activeView = "discover";
let authMode = "signin";
let allEvents = [];
let debounceTimer;
let demoMode = false;

const demoEventsKey = "gather-demo-events";
const demoRsvpsKey = "gather-demo-rsvps";

function getDemoEvents() {
    try {
        const saved = localStorage.getItem(demoEventsKey);
        if (saved) return JSON.parse(saved);
    } catch {
        localStorage.removeItem(demoEventsKey);
    }

    const examples = [
        ["Design Systems Workshop", "Build reusable components and align your team around a shared visual language.", "Workshop", "Innovation Hub", 2, "Product Guild", 24, 18],
        ["Friday Team Social", "Wrap up the week with casual games, snacks, and a few friendly challenges.", "Social", "The Rooftop", 5, "People Team", 40, 31],
        ["Community 5K Run", "An easy-paced run for every level, followed by coffee and conversation.", "Sports", "Riverside Park", 8, "Wellness Club", 60, 42],
        ["AI for Product Teams", "A practical session on identifying opportunities and safely adopting AI workflows.", "Talk", "Auditorium A", 11, "Engineering", 80, 56],
        ["Volunteer Garden Day", "Help plant herbs and vegetables with the local community garden team.", "Volunteer", "Oak Street Garden", 14, "Community Office", 30, 19]
    ];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const events = examples.map((item, index) => {
        const start = new Date(today);
        start.setDate(start.getDate() + item[4]);
        start.setHours(index === 2 ? 8 : 17, 0, 0, 0);
        return {
            id: `demo-${index + 1}`, title: item[0], description: item[1],
            category: item[2], location: item[3], start_at: start.toISOString(),
            team_name: item[5], capacity: item[6], attending: item[7], image_url: ""
        };
    });
    localStorage.setItem(demoEventsKey, JSON.stringify(events));
    return events;
}

function getDemoRsvps() {
    try {
        return new Set(JSON.parse(localStorage.getItem(demoRsvpsKey) || "[]"));
    } catch {
        localStorage.removeItem(demoRsvpsKey);
        return new Set();
    }
}

function loadDemoEvents() {
    allEvents = getDemoEvents();
    joinedEvents = getDemoRsvps();
    const teams = [...new Set(allEvents.map(item => item.team_name))].sort();
    const selectedTeam = teamFilter.value;
    teamFilter.innerHTML = '<option value="">Everyone</option>' +
        teams.map(team => `<option value="${escapeHtml(team)}">${escapeHtml(team)}</option>`).join("");
    teamFilter.value = teams.includes(selectedTeam) ? selectedTeam : "";

    const search = searchInput.value.trim().toLowerCase();
    const events = allEvents.filter(item => {
        const matchesCategory = activeCategory === "All" || item.category === activeCategory;
        const matchesTeam = !teamFilter.value || item.team_name === teamFilter.value;
        const searchable = `${item.title} ${item.description} ${item.location} ${item.team_name}`.toLowerCase();
        const matchesSearch = !search || searchable.includes(search);
        const matchesView = activeView !== "mine" || joinedEvents.has(String(item.id)) || item.created_by === "demo";
        return matchesCategory && matchesTeam && matchesSearch && matchesView;
    });

    document.querySelector("#listHeading").textContent = activeView === "mine" ? "Your events" : "Upcoming events";
    eventCount.textContent = `${events.length} ${events.length === 1 ? "event" : "events"}`;
    if (!events.length) {
        eventGrid.innerHTML = '<div class="empty-state"><strong>No events found</strong><p>Try changing your filters, or create a new event.</p></div>';
        return;
    }

    eventGrid.innerHTML = events.map(item => {
        const joined = joinedEvents.has(String(item.id));
        const full = item.attending >= item.capacity;
        return `
            <article class="event-card">
                <div class="event-image"><span class="event-category">${escapeHtml(item.category)}</span></div>
                <div class="event-content">
                    <div class="event-date">${escapeHtml(formatDate(item.start_at))}</div>
                    <h3>${escapeHtml(item.title)}</h3>
                    <p class="event-description">${escapeHtml(item.description)}</p>
                    <div class="event-meta">
                        <span>📍 ${escapeHtml(item.location)}</span>
                        <span>◉ ${escapeHtml(item.team_name)}</span>
                    </div>
                    <div class="event-footer">
                        <span class="attendees">${item.attending} / ${item.capacity} going</span>
                        <button class="join-button ${joined ? "joined" : ""}" data-event-id="${escapeHtml(item.id)}" ${joined || full ? "disabled" : ""}>
                            ${joined ? "Joined ✓" : full ? "Full" : "Join"}
                        </button>
                    </div>
                </div>
            </article>
        `;
    }).join("");
}

function escapeHtml(value) {
    const element = document.createElement("span");
    element.textContent = value ?? "";
    return element.innerHTML;
}

function showToast(message) {
    toast.textContent = message;
    toast.classList.add("show");
    window.setTimeout(() => toast.classList.remove("show"), 2800);
}

function formatDate(value) {
    return new Intl.DateTimeFormat(undefined, {
        weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit"
    }).format(new Date(value));
}

function setAccount(user) {
    currentUser = user;
    const email = user?.email || "";
    document.querySelector("#profileAvatar").textContent = email ? email.slice(0, 2).toUpperCase() : "?";
    document.querySelector("#accountName").textContent = email || "Not signed in";
    document.querySelector("#accountHint").textContent = user ? "Signed in" : "Sign in to join events";
    document.querySelector("#accountButton").setAttribute("aria-label", user ? `Account: ${email}` : "Sign in");
}

function showError(message) {
    eventGrid.innerHTML = `<div class="empty-state"><strong>Setup needed</strong><p>${escapeHtml(message)}</p></div>`;
    eventCount.textContent = "";
}

async function loadEvents() {
    if (demoMode) {
        loadDemoEvents();
        return;
    }
    if (!db) return;
    eventGrid.innerHTML = '<div class="empty-state">Loading events…</div>';

    const { data: rows, error } = await db
        .from("events")
        .select("id,title,description,category,location,start_at,capacity,team_name,image_url,created_by")
        .order("start_at", { ascending: true });
    if (error) {
        showError(`Could not load events: ${error.message}`);
        return;
    }

    allEvents = rows || [];
    joinedEvents = new Set();
    if (currentUser) {
        const { data: registrations, error: registrationError } = await db
            .from("event_attendees")
            .select("event_id")
            .eq("user_id", currentUser.id);
        if (registrationError) {
            showError(`Could not load your RSVPs: ${registrationError.message}`);
            return;
        }
        joinedEvents = new Set((registrations || []).map(item => String(item.event_id)));
    }

    const teams = [...new Set(allEvents.map(item => item.team_name).filter(Boolean))].sort();
    const selectedTeam = teamFilter.value;
    teamFilter.innerHTML = '<option value="">Everyone</option>' +
        teams.map(team => `<option value="${escapeHtml(team)}">${escapeHtml(team)}</option>`).join("");
    teamFilter.value = teams.includes(selectedTeam) ? selectedTeam : "";

    const eventIds = allEvents.map(item => item.id);
    const countsById = new Map();
    if (eventIds.length) {
        const { data: counts, error: countError } = await db.rpc("get_event_counts", { p_event_ids: eventIds });
        if (countError) {
            showError(`Could not load attendance counts: ${countError.message}`);
            return;
        }
        (counts || []).forEach(item => countsById.set(String(item.event_id), Number(item.attendee_count)));
    }

    const search = searchInput.value.trim().toLowerCase();
    const events = allEvents.filter(item => {
        const matchesCategory = activeCategory === "All" || item.category === activeCategory;
        const matchesTeam = !teamFilter.value || item.team_name === teamFilter.value;
        const searchable = `${item.title} ${item.description} ${item.location} ${item.team_name}`.toLowerCase();
        const matchesSearch = !search || searchable.includes(search);
        const matchesView = activeView !== "mine" || (
            currentUser && (joinedEvents.has(String(item.id)) || item.created_by === currentUser.id)
        );
        return matchesCategory && matchesTeam && matchesSearch && matchesView;
    });

    document.querySelector("#listHeading").textContent = activeView === "mine" ? "Your events" : "Upcoming events";
    eventCount.textContent = `${events.length} ${events.length === 1 ? "event" : "events"}`;
    if (!events.length) {
        const message = activeView === "mine" && !currentUser
            ? "Sign in to see events you created or joined."
            : "Try changing your filters, or create a new event.";
        eventGrid.innerHTML = `<div class="empty-state"><strong>No events found</strong><p>${message}</p></div>`;
        return;
    }

    eventGrid.innerHTML = events.map(item => {
        const attendees = countsById.get(String(item.id)) || 0;
        const joined = joinedEvents.has(String(item.id));
        const full = attendees >= item.capacity;
        const label = joined ? "Joined ✓" : (!currentUser ? "Sign in to join" : full ? "Full" : "Join");
        return `
            <article class="event-card">
                <div class="event-image" data-image="${escapeHtml(item.image_url || "")}">
                    <span class="event-category">${escapeHtml(item.category)}</span>
                </div>
                <div class="event-content">
                    <div class="event-date">${escapeHtml(formatDate(item.start_at))}</div>
                    <h3>${escapeHtml(item.title)}</h3>
                    <p class="event-description">${escapeHtml(item.description)}</p>
                    <div class="event-meta">
                        <span>📍 ${escapeHtml(item.location)}</span>
                        <span>◉ ${escapeHtml(item.team_name)}</span>
                    </div>
                    <div class="event-footer">
                        <span class="attendees">${attendees} / ${item.capacity} going</span>
                        <button class="join-button ${joined ? "joined" : ""}" data-event-id="${item.id}" ${joined || full ? "disabled" : ""}>
                            ${label}
                        </button>
                    </div>
                </div>
            </article>
        `;
    }).join("");

    eventGrid.querySelectorAll(".event-image[data-image]").forEach(element => {
        const value = element.dataset.image;
        if (!value) return;
        try {
            const image = new URL(value);
            if (image.protocol === "https:" || image.protocol === "http:") {
                element.style.backgroundImage = `linear-gradient(180deg, rgba(29,27,41,.02), rgba(29,27,41,.12)), url("${image.href}")`;
            }
        } catch {
            // Ignore invalid optional image URLs.
        }
    });
}

async function joinEvent(button) {
    if (demoMode) {
        const eventId = button.dataset.eventId;
        const events = getDemoEvents();
        const item = events.find(event => String(event.id) === eventId);
        if (!item || item.attending >= item.capacity || joinedEvents.has(eventId)) return;
        item.attending += 1;
        joinedEvents.add(eventId);
        localStorage.setItem(demoEventsKey, JSON.stringify(events));
        localStorage.setItem(demoRsvpsKey, JSON.stringify([...joinedEvents]));
        showToast("RSVP saved in this browser.");
        loadDemoEvents();
        return;
    }
    if (!currentUser) {
        authModal.showModal();
        return;
    }
    button.disabled = true;
    const { error } = await db.rpc("join_event", { p_event_id: Number(button.dataset.eventId) });
    if (error) {
        showToast(error.message);
        button.disabled = false;
        return;
    }
    showToast("You're going!");
    await loadEvents();
}

eventGrid.addEventListener("click", event => {
    const button = event.target.closest(".join-button");
    if (button) joinEvent(button);
});

document.querySelector("#openCreateModal").addEventListener("click", () => {
    if (!currentUser && !demoMode) {
        authModal.showModal();
        showToast("Sign in to create an event.");
        return;
    }
    formError.textContent = "";
    eventModal.showModal();
});

document.querySelector("#accountButton").addEventListener("click", async () => {
    if (demoMode) {
        showToast("Demo mode: changes are saved in this browser only.");
        return;
    }
    if (!currentUser) {
        authError.textContent = "";
        authModal.showModal();
        return;
    }
    const { error } = await db.auth.signOut();
    if (error) {
        showToast(`Could not sign out: ${error.message}`);
        return;
    }
    showToast("Signed out.");
});

document.querySelectorAll("[data-close]").forEach(button => {
    button.addEventListener("click", () => document.getElementById(button.dataset.close).close());
});

document.querySelector("#categoryFilters").addEventListener("click", event => {
    const button = event.target.closest(".pill");
    if (!button) return;
    categoryFilters.querySelectorAll(".pill").forEach(pill => pill.classList.remove("active"));
    button.classList.add("active");
    activeCategory = button.dataset.category;
    loadEvents();
});

document.querySelectorAll(".nav-item").forEach(button => {
    button.addEventListener("click", () => {
        document.querySelectorAll(".nav-item").forEach(item => item.classList.remove("active"));
        button.classList.add("active");
        activeView = button.dataset.view;
        loadEvents();
    });
});

searchInput.addEventListener("input", () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(loadEvents, 200);
});
teamFilter.addEventListener("change", loadEvents);

eventForm.addEventListener("submit", async event => {
    event.preventDefault();
    formError.textContent = "";
    const values = Object.fromEntries(new FormData(eventForm).entries());
    const submit = eventForm.querySelector('[type="submit"]');
    submit.disabled = true;
    if (demoMode) {
        const events = getDemoEvents();
        events.push({
            id: `demo-${Date.now()}`, title: values.title.trim(),
            description: values.description.trim(), category: values.category,
            team_name: values.team_name.trim(), location: values.location.trim(),
            start_at: new Date(values.start_at).toISOString(), capacity: Number(values.capacity),
            attending: 0, image_url: values.image_url.trim() || "", created_by: "demo"
        });
        localStorage.setItem(demoEventsKey, JSON.stringify(events));
        submit.disabled = false;
        eventForm.reset();
        eventModal.close();
        showToast("Event saved in this browser.");
        loadDemoEvents();
        return;
    }
    const { error } = await db.from("events").insert({
        title: values.title.trim(), description: values.description.trim(),
        category: values.category, team_name: values.team_name.trim(),
        location: values.location.trim(), start_at: new Date(values.start_at).toISOString(),
        capacity: Number(values.capacity), image_url: values.image_url.trim() || null,
        created_by: currentUser.id
    });
    submit.disabled = false;
    if (error) {
        formError.textContent = `Could not publish event: ${error.message}`;
        return;
    }
    eventForm.reset();
    eventModal.close();
    showToast("Event published for your team.");
    await loadEvents();
});

document.querySelector("#authModeToggle").addEventListener("click", () => {
    authMode = authMode === "signin" ? "signup" : "signin";
    document.querySelector("#authTitle").textContent = authMode === "signin" ? "Sign in" : "Create your account";
    document.querySelector("#authSubmit").textContent = authMode === "signin" ? "Sign in" : "Sign up";
    document.querySelector("#authModeToggle").textContent = authMode === "signin" ? "Need an account? Sign up" : "Already have an account? Sign in";
    authError.textContent = "";
});

authForm.addEventListener("submit", async event => {
    event.preventDefault();
    authError.textContent = "";
    const submit = document.querySelector("#authSubmit");
    submit.disabled = true;
    const form = new FormData(authForm);
    const credentials = { email: form.get("email"), password: form.get("password") };
    const result = authMode === "signin"
        ? await db.auth.signInWithPassword(credentials)
        : await db.auth.signUp(credentials);
    submit.disabled = false;
    if (result.error) {
        authError.textContent = result.error.message;
        return;
    }
    if (authMode === "signup" && !result.data.session) {
        authError.textContent = "Check your email to confirm your account, then sign in.";
        return;
    }
    authForm.reset();
    authModal.close();
    showToast(authMode === "signup" ? "Account created." : "Welcome back!");
});

for (const dialog of [eventModal, authModal]) {
    dialog.addEventListener("click", event => {
        if (event.target === dialog) dialog.close();
    });
}

async function start() {
    const hasSupabaseConfig = config.supabaseUrl && config.supabaseAnonKey &&
        !config.supabaseUrl.includes("YOUR-PROJECT") &&
        !config.supabaseAnonKey.includes("YOUR-SUPABASE");
    if (!hasSupabaseConfig || !window.supabase?.createClient) {
        demoMode = true;
        document.querySelector(".team-label").textContent = "LOCAL DEMO";
        setAccount(null);
        loadDemoEvents();
        showToast("Demo mode: saved in this browser only.");
        return;
    }
    db = window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey);
    const { data, error } = await db.auth.getSession();
    if (error) {
        showError(`Could not connect to Supabase: ${error.message}`);
        return;
    }
    setAccount(data.session?.user || null);
    db.auth.onAuthStateChange((_event, session) => {
        window.setTimeout(() => {
            setAccount(session?.user || null);
            loadEvents();
        }, 0);
    });
    await loadEvents();
}

start();
