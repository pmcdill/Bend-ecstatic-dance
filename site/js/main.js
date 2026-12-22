(() => {
  'use strict';

  // ---------- scroll reveal ----------
  // Content fades/rises into place as it scrolls into view. Gated behind
  // `.js` on <html> — the `.reveal` CSS only applies under that class, so if
  // this script never runs (disabled JS, or a syntax error upstream), every
  // element stays at its normal, fully-visible layout instead of being
  // stuck invisible.
  document.documentElement.classList.add('js');

  const revealObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-visible');
      revealObserver.unobserve(entry.target);
    });
  }, { threshold: .15, rootMargin: '0px 0px -40px 0px' });

  function reveal(el, delayMs) {
    if (!el) return;
    el.classList.add('reveal');
    if (delayMs) el.style.transitionDelay = delayMs + 'ms';
    revealObserver.observe(el);
  }

  function revealAll(els, stepMs) {
    Array.prototype.forEach.call(els, (el, i) => reveal(el, i * (stepMs || 70)));
  }

  // ---------- schedule/artist content, loaded from content/schedule.json ----------
  // (that file is what Decap CMS at /admin edits — see admin/config.yml)
  let WEEKS_BY_ID = {};

  // Each week entry carries its own explicit `date` (set via the CMS date
  // picker) instead of being inferred from its position in the list — so
  // bookings don't need to be back-to-back Thursdays. The site sorts all
  // entries by date and shows whichever booked date comes up next as
  // "This week's DJ," then the next three after that.
  const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  // Returns null (rather than throwing) for a missing/malformed date, so one
  // incomplete CMS entry can be skipped instead of taking down the whole
  // schedule fetch — see the filter in loadSchedule below.
  function parseISODate(str) {
    if (typeof str !== 'string') return null;
    const [y, m, d] = str.split('-').map(Number);
    if (!y || !m || !d) return null;
    const date = new Date(y, m - 1, d);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function startOfToday() {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }

  function monthDay(date) {
    return MONTH_NAMES[date.getMonth()] + ' ' + date.getDate();
  }

  function assignDateFields(weeks) {
    weeks.forEach((week) => {
      const date = parseISODate(week.date);
      week._date = date;
      week.dateLabel = date ? monthDay(date) : '';
      // Computed from the actual date rather than hardcoded, so a week
      // moved off its usual Thursday (e.g. around a holiday) still shows
      // its real day name instead of a stale "Thursday".
      week.dateDisplay = date ? WEEKDAY_NAMES[date.getDay()] + ' · ' + monthDay(date) : '';
    });
  }

  function dateKey(date) {
    return date.getFullYear() + '-' + date.getMonth() + '-' + date.getDate();
  }

  // ---------- shared modal accessibility (focus trap, Escape-to-close,
  // focus returned to whatever triggered the modal) — used by both the
  // artist modal and the calendar modal below ----------
  function getFocusable(container) {
    return Array.from(container.querySelectorAll('a[href], button:not([disabled])'));
  }

  function makeModalController(overlayEl, innerEl, closeFn) {
    let lastFocused = null;

    document.addEventListener('keydown', (e) => {
      if (overlayEl.hidden) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        closeFn();
        return;
      }
      if (e.key !== 'Tab') return;
      const focusable = getFocusable(innerEl);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      // Cycle Tab/Shift+Tab within the modal instead of letting focus
      // escape to the page underneath.
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    });

    return {
      open() {
        lastFocused = document.activeElement;
        overlayEl.hidden = false;
        // Force a style flush between un-hiding and adding `.is-open` —
        // otherwise the browser can coalesce both changes into one frame
        // and the opacity/transform transition never gets a start state
        // to animate from, so it'd just snap straight to visible.
        void overlayEl.offsetHeight;
        overlayEl.classList.add('is-open');
        const focusable = getFocusable(innerEl);
        (focusable[0] || innerEl).focus();
      },
      close() {
        overlayEl.classList.remove('is-open');
        // `hidden` is set once the close transition finishes (transitionend),
        // with a timeout fallback in case that event never fires (no
        // transitioning property matched, or the element was already
        // mid-transition) — either way the modal must not get stuck visible.
        const finish = () => { overlayEl.hidden = true; };
        overlayEl.addEventListener('transitionend', finish, { once: true });
        setTimeout(finish, 350);
        if (lastFocused && typeof lastFocused.focus === 'function') lastFocused.focus();
        lastFocused = null;
      },
    };
  }

  // ---------- artist modal ----------
  const artistModal = document.getElementById('artist-modal');
  const artistModalInner = artistModal.querySelector('.modal');
  const artistModalCtl = makeModalController(artistModal, artistModalInner, closeArtistModal);
  const modalDate = document.getElementById('modal-date');
  const modalTypeBadge = document.getElementById('modal-type-badge');
  const modalName = document.getElementById('modal-name');
  const modalTypeLabel = document.getElementById('modal-type-label');
  const modalDj = document.getElementById('modal-dj');
  const modalSetLabel = document.getElementById('modal-set-label');
  const modalSet = document.getElementById('modal-set');
  const modalSocials = document.getElementById('modal-socials');
  const modalSomalabDivider = document.getElementById('modal-somalab-divider');
  const modalSomalabLabel = document.getElementById('modal-somalab-label');
  const modalSomalabRow = document.getElementById('modal-somalab-row');
  const modalSomalabInstructor = document.getElementById('modal-somalab-instructor');
  const modalSomalabActivity = document.getElementById('modal-somalab-activity');
  const modalSomalabBlurb = document.getElementById('modal-somalab-blurb');
  const modalTicketLink = document.getElementById('modal-ticket-link');
  const modalPhotoImg = document.getElementById('modal-photo-img');
  const modalPhotoPlaceholder = document.getElementById('modal-photo-placeholder');
  const modalInstructorImg = document.getElementById('modal-instructor-img');
  const modalInstructorPlaceholder = document.getElementById('modal-instructor-placeholder');

  function setPhoto(imgEl, placeholderEl, src, alt, style) {
    if (!src) {
      imgEl.hidden = true;
      placeholderEl.hidden = false;
      return;
    }
    imgEl.alt = alt;
    imgEl.removeAttribute('style');
    Object.assign(imgEl.style, { objectPosition: '', transform: '', transformOrigin: '' }, style || {});
    // onerror covers a src that 404s (e.g. an uploaded photo later deleted
    // from the CMS while still referenced) — falls back to the placeholder
    // instead of the browser's broken-image icon.
    imgEl.onload = () => { placeholderEl.hidden = true; imgEl.hidden = false; };
    imgEl.onerror = () => { placeholderEl.hidden = false; imgEl.hidden = true; };
    imgEl.hidden = true;
    placeholderEl.hidden = true;
    imgEl.src = src;
  }

  const SOCIAL_ICONS = {
    websiteUrl: {
      label: 'Website',
      svg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.5"></circle><line x1="2.5" y1="12" x2="21.5" y2="12"></line><path d="M12 2.5c3 3 3 16 0 19"></path><path d="M12 2.5c-3 3-3 16 0 19"></path></svg>',
    },
    instagramUrl: {
      label: 'Instagram',
      svg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="5"></rect><circle cx="12" cy="12" r="4"></circle><circle cx="17.2" cy="6.8" r="0.6" fill="currentColor" stroke="none"></circle></svg>',
    },
    spotifyUrl: {
      label: 'Spotify',
      svg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.5"></circle><path d="M7 15c3-1 7-1 10 1"></path><path d="M6.3 11.3c4-1.2 8.7-1 12.2 1"></path><path d="M5.7 7.6c4.6-1.5 10.2-1.2 13.8 1"></path></svg>',
    },
    soundcloudUrl: {
      label: 'SoundCloud',
      svg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 17h11.5a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 5.8 9.6 3.5 3.5 0 0 0 4.5 17z"></path><line x1="6.5" y1="12.5" x2="6.5" y2="17"></line><line x1="9" y1="10.5" x2="9" y2="17"></line></svg>',
    },
  };

  function renderModalSocials(week) {
    modalSocials.innerHTML = '';
    Object.keys(SOCIAL_ICONS).forEach((key) => {
      const url = week[key];
      if (!url) return;
      const a = document.createElement('a');
      a.className = 'modal-social-link';
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener';
      a.setAttribute('aria-label', SOCIAL_ICONS[key].label);
      a.title = SOCIAL_ICONS[key].label;
      a.innerHTML = SOCIAL_ICONS[key].svg;
      modalSocials.appendChild(a);
    });
    // No CMS content to hide behind here — an empty container would still
    // take up its own margin/gap even with nothing inside it.
    modalSocials.hidden = modalSocials.children.length === 0;
  }

  function openArtistModal(id) {
    const week = WEEKS_BY_ID[id];
    if (!week || week.tba) return;
    modalDate.textContent = week.dateDisplay || '';
    modalTypeBadge.textContent = week.typeLabel || '';
    modalName.textContent = week.name;

    // Each of these is a CMS field paired with its own label/section — if
    // the organizer left it blank, hide the whole thing rather than showing
    // a heading over empty space.
    const hasBio = Boolean(week.bio);
    modalTypeLabel.hidden = !hasBio;
    modalDj.hidden = !hasBio;
    modalTypeLabel.textContent = week.typeLabel || '';
    modalDj.textContent = week.bio || '';

    const hasSetDesc = Boolean(week.setDescription);
    modalSetLabel.hidden = !hasSetDesc;
    modalSet.hidden = !hasSetDesc;
    modalSet.textContent = week.setDescription || '';

    const hasSomalab = Boolean(week.somaticInstructor || week.somaticOffering || week.somaticBlurb);
    modalSomalabDivider.hidden = !hasSomalab;
    modalSomalabLabel.hidden = !hasSomalab;
    modalSomalabRow.hidden = !hasSomalab;
    modalSomalabBlurb.hidden = !hasSomalab;
    modalSomalabLabel.textContent = 'SomaLab · 7pm · 45 mins';
    modalSomalabInstructor.textContent = week.somaticInstructor || '';
    modalSomalabActivity.textContent = week.somaticOffering || '';
    modalSomalabBlurb.textContent = week.somaticBlurb || '';
    setPhoto(modalPhotoImg, modalPhotoPlaceholder, week.photo, week.name);
    setPhoto(modalInstructorImg, modalInstructorPlaceholder, week.somaticInstructorPhoto, week.somaticInstructor);
    renderModalSocials(week);
    if (week.showTicketButton && week.ticketUrl) {
      modalTicketLink.href = week.ticketUrl;
      modalTicketLink.hidden = false;
    } else {
      modalTicketLink.hidden = true;
    }
    artistModalCtl.open();
    // Reset scroll position — this dialog is reused across weeks, so without
    // this a modal opened after scrolling through a longer one starts scrolled.
    artistModal.scrollTop = 0;
    artistModalInner.scrollTop = 0;
  }

  function closeArtistModal() {
    artistModalCtl.close();
  }

  // Trigger elements are always real <button>s (see renderFeatured and
  // renderScheduleList below), so the browser already fires 'click' on
  // Enter/Space natively — no manual keydown handling needed here.
  function wireModalTrigger(el) {
    el.addEventListener('click', () => openArtistModal(el.dataset.openModal));
  }

  document.getElementById('artist-modal-close').addEventListener('click', closeArtistModal);
  artistModal.addEventListener('click', (e) => {
    if (e.target === artistModal) closeArtistModal();
  });

  // ---------- hero + schedule rendering (from content/schedule.json) ----------
  const PLACEHOLDER_PHOTO_SVG = '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"></rect><circle cx="12" cy="12" r="3.5"></circle><path d="M8 5l1.5-2h5L16 5"></path></svg><span>Photo</span>';

  // Appends either the photo or a placeholder into `container` — including
  // when `src` is set but the file 404s (e.g. an uploaded photo later
  // deleted from the CMS while still referenced by a schedule entry), so a
  // missing image never shows the browser's broken-image icon.
  function appendPhoto(container, src, alt) {
    const placeholder = document.createElement('div');
    placeholder.className = 'ph-photo';
    placeholder.setAttribute('aria-hidden', 'true');
    placeholder.innerHTML = PLACEHOLDER_PHOTO_SVG;

    if (!src) {
      container.appendChild(placeholder);
      return;
    }

    const img = document.createElement('img');
    img.className = 'photo-img';
    img.alt = alt || '';
    img.hidden = true;
    img.addEventListener('load', () => { placeholder.hidden = true; img.hidden = false; });
    img.addEventListener('error', () => { placeholder.hidden = false; img.hidden = true; });
    img.src = src;

    container.appendChild(placeholder);
    container.appendChild(img);
  }

  // Shared by the empty-state (fetch succeeded, nothing upcoming) and
  // error-state (fetch failed) cases below.
  function renderScheduleFallback(container, html) {
    container.innerHTML = '';
    const msg = document.createElement('p');
    msg.className = 'schedule-fallback';
    msg.innerHTML = html;
    container.appendChild(msg);
  }

  function renderFeatured(week) {
    const slot = document.getElementById('featured-slot');
    const weekBanner = document.getElementById('week-banner');
    slot.innerHTML = '';

    if (!week) {
      // Nothing booked for the featured slot — the "This week's DJ" banner
      // would otherwise sit directly over blank space.
      weekBanner.hidden = true;
      renderScheduleFallback(slot, 'No dates are booked yet — see our <a href="https://www.instagram.com/bendecstaticdance" target="_blank" rel="noopener">Instagram</a> for updates, or check <a href="#location">Details</a> below.');
      return;
    }
    weekBanner.hidden = false;

    const hasTicket = Boolean(week.showTicketButton && week.ticketUrl);

    const photoDiv = document.createElement('div');
    photoDiv.className = 'featured-photo';
    appendPhoto(photoDiv, week.photo, week.name);

    const info = document.createElement('div');
    info.className = 'featured-info';

    const dateEl = document.createElement('div');
    dateEl.className = 'featured-date';
    dateEl.textContent = week.dateDisplay || '';
    info.appendChild(dateEl);

    const nameEl = document.createElement('div');
    nameEl.className = 'featured-name';
    nameEl.textContent = week.name;
    info.appendChild(nameEl);

    // Skipped entirely for a week marked "cancelled" (e.g. a holiday
    // message card standing in for an actual booked night) — venue/time
    // pills and a "Read more" button don't make sense when there's no
    // event to attend or read more about.
    if (!week.cancelled) {
      const pillRow = document.createElement('div');
      pillRow.className = 'pill-row';

      // Defaults match the regular weekly night — a week can override either
      // (or both) when a special event fills its slot at a different venue
      // or time. Built with DOM methods (not innerHTML) so venueName/timeLabel
      // go through textContent rather than being interpolated into markup.
      const venuePin = document.createElement('a');
      venuePin.className = 'pill pill--link';
      venuePin.href = week.venueUrl || 'https://maps.app.goo.gl/8AXYxkABnHr6uPQFA';
      venuePin.target = '_blank';
      venuePin.rel = 'noopener';
      venuePin.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>';
      venuePin.appendChild(document.createTextNode(week.venueName || 'The Glow Pad'));
      venuePin.insertAdjacentHTML('beforeend', '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>');
      pillRow.appendChild(venuePin);

      const timePill = document.createElement('span');
      timePill.className = 'pill';
      timePill.textContent = week.timeLabel || '8–10pm';
      pillRow.appendChild(timePill);
      if (week.typeLabel) {
        const typePill = document.createElement('span');
        typePill.className = 'pill';
        typePill.textContent = week.typeLabel;
        pillRow.appendChild(typePill);
      }
      info.appendChild(pillRow);
    }

    if (week.shortDescription) {
      const desc = document.createElement('p');
      desc.className = 'featured-desc';
      desc.textContent = week.shortDescription;
      info.appendChild(desc);
    }

    if (!week.cancelled) {
      const actions = document.createElement('div');
      actions.className = 'featured-actions';

      if (hasTicket) {
        const ticketLink = document.createElement('a');
        ticketLink.className = 'btn-primary';
        ticketLink.href = week.ticketUrl;
        ticketLink.target = '_blank';
        ticketLink.rel = 'noopener';
        ticketLink.textContent = 'Get tickets →';
        actions.appendChild(ticketLink);

        const readMoreBtn = document.createElement('button');
        readMoreBtn.type = 'button';
        readMoreBtn.className = 'btn-outline';
        readMoreBtn.dataset.openModal = week.id;
        readMoreBtn.textContent = 'Read more';
        wireModalTrigger(readMoreBtn);
        actions.appendChild(readMoreBtn);
      } else {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn-primary';
        btn.dataset.openModal = week.id;
        btn.textContent = 'Read more →';
        wireModalTrigger(btn);
        actions.appendChild(btn);
      }

      info.appendChild(actions);
    }

    slot.appendChild(photoDiv);
    slot.appendChild(info);
    reveal(slot);
  }

  function renderScheduleList(weeks) {
    const list = document.getElementById('schedule-list');

    if (!weeks.length) {
      // No additional bookings beyond (or instead of) the featured week —
      // otherwise the "Future artists" heading sits over blank space.
      renderScheduleFallback(list, 'No additional dates booked yet — check back soon, or see our <a href="https://www.instagram.com/bendecstaticdance" target="_blank" rel="noopener">Instagram</a> for updates.');
      return;
    }

    list.innerHTML = '';
    weeks.forEach((week, index) => {
      const item = document.createElement('div');
      item.className = 'schedule-item';

      const dateLabel = document.createElement('div');
      dateLabel.className = 'schedule-date-label';
      dateLabel.textContent = week.dateLabel || '';
      if (week.isSpecialEvent) {
        dateLabel.appendChild(document.createTextNode(' · '));
        const badge = document.createElement('span');
        badge.className = 'schedule-date-label-badge';
        badge.textContent = 'Special event';
        dateLabel.appendChild(badge);
      }
      item.appendChild(dateLabel);

      if (week.tba) {
        // Not interactive — no artist confirmed yet, so this stays a plain
        // display card rather than a button with nothing to activate.
        const card = document.createElement('div');
        card.className = 'schedule-card schedule-card--tba';

        const photo = document.createElement('div');
        photo.className = 'schedule-card-photo schedule-card-photo--tba';
        photo.textContent = '?';
        card.appendChild(photo);

        const body = document.createElement('div');
        body.className = 'schedule-card-body';
        const name = document.createElement('div');
        name.className = 'schedule-card-name schedule-card-name--tba';
        name.textContent = week.name || 'Artist to be announced';
        body.appendChild(name);
        if (week.shortDescription) {
          const desc = document.createElement('p');
          desc.className = 'schedule-card-desc schedule-card-desc--tba';
          desc.textContent = week.shortDescription;
          body.appendChild(desc);
        }
        card.appendChild(body);

        item.appendChild(card);
        list.appendChild(item);
        reveal(item, index * 90);
        return;
      }

      const hasTicket = Boolean(week.showTicketButton && week.ticketUrl);

      // Normally the whole card is a real <button> (gets keyboard reachability
      // and Enter/Space activation for free). But an <a> ticket link can't
      // legally nest inside a <button>, so when a ticket link is present the
      // clickable "open modal" area becomes an inner button (holding just the
      // body + arrow) instead, with the photo — and the ticket link directly
      // under it — living outside it as a sibling column. See .schedule-card-wrap.
      const card = document.createElement(hasTicket ? 'div' : 'button');
      card.className = (hasTicket ? 'schedule-card-wrap' : 'schedule-card') + (week.isSpecialEvent ? ' schedule-card--special' : '');
      const trigger = hasTicket ? document.createElement('button') : card;
      if (hasTicket) {
        trigger.type = 'button';
        trigger.className = 'schedule-card-trigger';
      }
      trigger.dataset.openModal = week.id;

      const photo = document.createElement('div');
      photo.className = 'schedule-card-photo';
      appendPhoto(photo, week.photo, week.name);

      let photoCol = null;
      if (hasTicket) {
        photoCol = document.createElement('div');
        photoCol.className = 'schedule-card-photo-col';
        photoCol.appendChild(photo);
      } else {
        trigger.appendChild(photo);
      }

      const body = document.createElement('div');
      body.className = 'schedule-card-body';

      const name = document.createElement('div');
      name.className = 'schedule-card-name';
      name.textContent = week.name;
      body.appendChild(name);

      if (week.typeLabel) {
        const type = document.createElement('div');
        type.className = 'schedule-card-type ' + (week.typeLabel === 'Live DJ set' ? 'schedule-card-type--live' : 'schedule-card-type--curated');
        type.textContent = week.typeLabel;
        body.appendChild(type);
      }

      if (week.shortDescription) {
        const desc = document.createElement('p');
        desc.className = 'schedule-card-desc';
        desc.textContent = week.shortDescription;
        body.appendChild(desc);
      }

      if (week.somaticOffering || week.somaticInstructor) {
        const somalab = document.createElement('div');
        somalab.className = 'schedule-card-somalab';
        const somalabLabel = document.createElement('span');
        somalabLabel.textContent = 'SomaLab:';
        somalab.appendChild(somalabLabel);
        let somalabText = ' ' + (week.somaticOffering || '');
        if (week.somaticInstructor) somalabText += ' by ' + week.somaticInstructor;
        somalab.appendChild(document.createTextNode(somalabText));
        body.appendChild(somalab);
      }

      trigger.appendChild(body);

      const arrow = document.createElement('div');
      arrow.className = 'schedule-card-arrow';
      arrow.setAttribute('aria-hidden', 'true');
      arrow.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>';
      trigger.appendChild(arrow);

      wireModalTrigger(trigger);

      if (hasTicket) {
        const ticketLink = document.createElement('a');
        ticketLink.className = 'btn-primary schedule-card-ticket-link';
        ticketLink.href = week.ticketUrl;
        ticketLink.target = '_blank';
        ticketLink.rel = 'noopener';
        ticketLink.textContent = 'Get tickets →';
        photoCol.appendChild(ticketLink);

        card.appendChild(photoCol);
        card.appendChild(trigger);
      }

      item.appendChild(card);
      list.appendChild(item);
      reveal(item, index * 90);
    });
  }

  async function loadSchedule() {
    try {
      const res = await fetch('content/schedule.json', { cache: 'no-store' });
      if (!res.ok) throw new Error('content/schedule.json responded with ' + res.status);
      const data = await res.json();
      const allWeeks = Array.isArray(data.weeks) ? data.weeks : [];
      assignDateFields(allWeeks);

      // A CMS entry saved without a date can't be placed in the schedule —
      // skip it (rather than letting it break every other entry) and warn
      // so the gap gets noticed and fixed at the source.
      const weeks = allWeeks.filter((w) => w._date);
      if (weeks.length !== allWeeks.length) {
        const skipped = allWeeks.filter((w) => !w._date).map((w) => w.name || '(unnamed)');
        console.warn('Schedule: skipping entr' + (skipped.length === 1 ? 'y' : 'ies') + ' missing a valid date:', skipped);
      }

      weeks.sort((a, b) => a._date - b._date);
      WEEKS_BY_ID = {};
      weeks.forEach((w, i) => {
        // Fall back to a positional id for entries the CMS saved without
        // one, so they don't all collide under the same "undefined" key.
        if (!w.id) w.id = 'week-' + i;
        WEEKS_BY_ID[w.id] = w;
      });

      // Only ever show the next booked date as "This week's DJ" plus the
      // next three after it — never more than 4, and never a date that's
      // already passed.
      const today = startOfToday();
      const upcoming = weeks.filter((w) => w._date.getTime() >= today.getTime());
      const shown = upcoming.slice(0, 4);

      renderFeatured(shown[0]);
      renderScheduleList(shown.slice(1));
      buildCalendarData(shown);
    } catch (err) {
      console.error('Failed to load schedule content:', err);
      document.getElementById('week-banner').hidden = true;
      renderScheduleFallback(document.getElementById('featured-slot'), 'Couldn\'t load this week\'s schedule. Try refreshing, or see our <a href="https://www.instagram.com/bendecstaticdance" target="_blank" rel="noopener">Instagram</a> for updates.');
      renderScheduleFallback(document.getElementById('schedule-list'), 'See our <a href="https://www.instagram.com/bendecstaticdance" target="_blank" rel="noopener">Instagram</a> for upcoming dates.');
    }
  }

  // ---------- venue details (from content/details.json) ----------
  let VENUE_DETAILS = {};

  async function loadDetails() {
    try {
      const res = await fetch('content/details.json', { cache: 'no-store' });
      const details = await res.json();
      VENUE_DETAILS = details;
      document.getElementById('detail-when').textContent = details.when || '';
      document.getElementById('detail-price').textContent = details.price || '';
      document.getElementById('detail-ages').textContent = details.ages || '';
      document.getElementById('detail-bring').textContent = details.bring || '';
      document.getElementById('modal-footer-price').textContent = details.price || '';
    } catch (err) {
      console.error('Failed to load venue details:', err);
    }
  }

  // ---------- announcement banner (from content/announcement.json) ----------
  // Keyed to the message text itself (not just "dismissed: true") so editing
  // the message — e.g. swapping last week's notice for a new one — shows it
  // again even to visitors who'd dismissed the old one.
  function announcementDismissKey(message) {
    return 'announcementDismissed:' + message;
  }

  async function loadAnnouncement() {
    const bar = document.getElementById('announcement-bar');
    const textEl = document.getElementById('announcement-bar-text');
    const linkEl = document.getElementById('announcement-bar-link');
    const closeBtn = document.getElementById('announcement-bar-close');

    try {
      const res = await fetch('content/announcement.json', { cache: 'no-store' });
      const data = await res.json();
      if (!data.enabled || !data.message) return;

      let dismissed = false;
      try {
        dismissed = localStorage.getItem(announcementDismissKey(data.message)) === '1';
      } catch (err) {
        // Private browsing / blocked storage — fall through and just show it.
      }
      if (dismissed) return;

      textEl.textContent = data.message;
      if (data.linkUrl && data.linkText) {
        linkEl.href = data.linkUrl;
        linkEl.textContent = data.linkText;
        linkEl.hidden = false;
      }
      bar.hidden = false;

      closeBtn.addEventListener('click', () => {
        bar.hidden = true;
        try {
          localStorage.setItem(announcementDismissKey(data.message), '1');
        } catch (err) {
          // Nothing to persist to — it'll just show again next visit.
        }
      });
    } catch (err) {
      console.error('Failed to load announcement:', err);
    }
  }

  // ---------- calendar modal ----------
  const calendarModal = document.getElementById('calendar-modal');
  const calendarModalInner = calendarModal.querySelector('.modal');
  const calendarModalCtl = makeModalController(calendarModal, calendarModalInner, closeCalendarModal);
  const calMonthLabel = document.getElementById('cal-month-label');
  const calWeekdays = document.getElementById('cal-weekdays');
  const calCells = document.getElementById('cal-cells');
  const calPrevBtn = document.getElementById('cal-prev');
  const calNextBtn = document.getElementById('cal-next');

  // Populated from the live schedule (see buildCalendarData) instead of being
  // hardcoded, so the calendar always spans exactly the Thursdays currently
  // in content/schedule.json — whatever those roll forward to.
  let CAL_MONTHS = [];
  let CAL_EVENTS = {};
  let CAL_THIS_WEEK_KEY = '';
  const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  let calMonthIndex = 0;

  function buildCalendarData(weeks) {
    if (!weeks.length) {
      const now = new Date();
      CAL_MONTHS = [{ y: now.getFullYear(), m: now.getMonth(), label: MONTH_NAMES[now.getMonth()] + ' ' + now.getFullYear() }];
      CAL_EVENTS = {};
      CAL_THIS_WEEK_KEY = '';
      calMonthIndex = 0;
      return;
    }

    const start = weeks[0]._date;
    const end = weeks[weeks.length - 1]._date;
    const months = [];
    let y = start.getFullYear();
    let m = start.getMonth();
    const endY = end.getFullYear();
    const endM = end.getMonth();
    while (y < endY || (y === endY && m <= endM)) {
      months.push({ y, m, label: MONTH_NAMES[m] + ' ' + y });
      m += 1;
      if (m > 11) { m = 0; y += 1; }
    }
    CAL_MONTHS = months;

    const events = {};
    weeks.forEach((week) => {
      events[dateKey(week._date)] = { tba: !!week.tba, name: week.tba ? 'TBA' : week.name };
    });
    CAL_EVENTS = events;
    CAL_THIS_WEEK_KEY = dateKey(weeks[0]._date);
    calMonthIndex = 0;
  }

  WEEKDAYS.forEach((w) => {
    const el = document.createElement('div');
    el.className = 'cal-weekday';
    el.textContent = w;
    calWeekdays.appendChild(el);
  });

  function renderCalendar() {
    const cm = CAL_MONTHS[calMonthIndex];
    calMonthLabel.textContent = cm.label;
    calPrevBtn.disabled = calMonthIndex === 0;
    calNextBtn.disabled = calMonthIndex === CAL_MONTHS.length - 1;

    calCells.innerHTML = '';
    const firstDow = new Date(cm.y, cm.m, 1).getDay();
    const daysIn = new Date(cm.y, cm.m + 1, 0).getDate();

    for (let i = 0; i < firstDow; i++) {
      const cell = document.createElement('div');
      cell.className = 'cal-cell';
      calCells.appendChild(cell);
    }

    for (let d = 1; d <= daysIn; d++) {
      const key = cm.y + '-' + cm.m + '-' + d;
      const isThu = new Date(cm.y, cm.m, d).getDay() === 4;
      const ev = CAL_EVENTS[key];
      const isNow = key === CAL_THIS_WEEK_KEY;

      const cell = document.createElement('div');
      cell.className = 'cal-cell';
      if (ev && !ev.tba) {
        cell.classList.add('cal-cell--event');
        if (isNow) cell.classList.add('cal-cell--now');
      } else if (ev && ev.tba) {
        cell.classList.add('cal-cell--tba');
      } else if (isThu) {
        cell.classList.add('cal-cell--thu');
      }

      const num = document.createElement('div');
      num.className = 'cal-cell-num';
      num.textContent = String(d);
      cell.appendChild(num);

      const name = document.createElement('div');
      name.className = 'cal-cell-name';
      name.textContent = ev ? ev.name : '';
      cell.appendChild(name);

      calCells.appendChild(cell);
    }
  }

  calPrevBtn.addEventListener('click', () => {
    calMonthIndex = Math.max(0, calMonthIndex - 1);
    renderCalendar();
  });
  calNextBtn.addEventListener('click', () => {
    calMonthIndex = Math.min(CAL_MONTHS.length - 1, calMonthIndex + 1);
    renderCalendar();
  });

  function openCalendarModal() {
    renderCalendar();
    calendarModalCtl.open();
    calendarModal.scrollTop = 0;
    calendarModalInner.scrollTop = 0;
  }

  function closeCalendarModal() {
    calendarModalCtl.close();
  }

  document.getElementById('open-calendar-btn').addEventListener('click', openCalendarModal);
  document.getElementById('calendar-modal-close').addEventListener('click', closeCalendarModal);
  calendarModal.addEventListener('click', (e) => {
    if (e.target === calendarModal) closeCalendarModal();
  });

  // ---------- feedback modal ----------
  // Guarded on the modal's presence: the "Share feedback" section (and this
  // modal) is temporarily removed from index.html until email delivery is
  // configured, so none of this should run — or throw — while it's gone.
  const feedbackModal = document.getElementById('feedback-modal');
  if (feedbackModal) {
    const feedbackModalInner = feedbackModal.querySelector('.modal');
    const feedbackModalCtl = makeModalController(feedbackModal, feedbackModalInner, closeFeedbackModal);
    const feedbackForm = document.getElementById('feedback-form');
    const feedbackTypeInputs = feedbackForm.querySelectorAll('input[name="feedback-type"]');
    const feedbackContactFields = document.getElementById('feedback-contact-fields');
    const feedbackStatus = document.getElementById('feedback-status');
    const feedbackSubmitBtn = document.getElementById('feedback-submit-btn');

    function openFeedbackModal() {
      feedbackModalCtl.open();
      feedbackModal.scrollTop = 0;
      feedbackModalInner.scrollTop = 0;
    }

    function closeFeedbackModal() {
      feedbackModalCtl.close();
    }

    function updateFeedbackContactFields() {
      const checked = feedbackForm.querySelector('input[name="feedback-type"]:checked');
      feedbackContactFields.hidden = !checked || checked.value !== 'contact';
    }
    feedbackTypeInputs.forEach((input) => input.addEventListener('change', updateFeedbackContactFields));

    document.getElementById('open-feedback-btn').addEventListener('click', openFeedbackModal);
    document.getElementById('feedback-modal-close').addEventListener('click', closeFeedbackModal);
    feedbackModal.addEventListener('click', (e) => {
      if (e.target === feedbackModal) closeFeedbackModal();
    });

    function setFeedbackStatus(text, kind) {
      feedbackStatus.textContent = text;
      feedbackStatus.className = 'feedback-status' + (kind ? ' feedback-status--' + kind : '');
    }

    feedbackForm.addEventListener('submit', async (e) => {
      e.preventDefault();

      const honeypot = document.getElementById('feedback-website').value;
      const type = feedbackForm.querySelector('input[name="feedback-type"]:checked').value;
      const message = document.getElementById('feedback-message').value.trim();
      const name = document.getElementById('feedback-name').value.trim();
      const email = document.getElementById('feedback-email').value.trim();
      const phone = document.getElementById('feedback-phone').value.trim();

      if (!message) {
        setFeedbackStatus('Please add a message before sending.', 'error');
        return;
      }
      if (type === 'contact' && !email && !phone) {
        setFeedbackStatus('Add an email or phone number so we can reach you — or switch to anonymous.', 'error');
        return;
      }

      // A bot that filled in the honeypot gets a fake "success" with nothing
      // actually submitted, rather than an error that would tip it off.
      if (honeypot) {
        feedbackForm.reset();
        updateFeedbackContactFields();
        setFeedbackStatus('Thanks for your feedback!', 'success');
        setTimeout(closeFeedbackModal, 1200);
        return;
      }

      feedbackSubmitBtn.disabled = true;
      setFeedbackStatus('Sending…');

      try {
        const res = await fetch('/api/feedback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type, message, name, email, phone, website: honeypot }),
        });
        if (!res.ok) throw new Error('Request failed with ' + res.status);

        feedbackForm.reset();
        updateFeedbackContactFields();
        setFeedbackStatus('Thanks for your feedback!', 'success');
        setTimeout(closeFeedbackModal, 1200);
      } catch (err) {
        console.error('Failed to submit feedback:', err);
        setFeedbackStatus('Something went wrong sending that — mind trying again, or emailing us directly?', 'error');
      } finally {
        feedbackSubmitBtn.disabled = false;
      }
    });
  }

  // ---------- "what exactly is ecstatic dance" voice switcher ----------
  const VOICES = {
    poet: { label: 'Poet-philosopher', text: 'To dance ecstatically is to become, for one trembling hour, a rumor of the wind — a body unlearning its edges, remembering it was always music only pretending to be still.' },
    dict: { label: 'Edance facilitator', text: 'A freeform movement practice performed without steps, speech, or shoes, in which participants move spontaneously to a live DJ’s set. See also: joy, sweat, catharsis.' },
    uncle: { label: 'Uncle Steve', text: 'So let me get this straight — you drive across town on a Thursday to flail around barefoot in the dark, no beer, and nobody’s allowed to TALK? …And you LIKE it?' },
    dj: { label: 'The hype DJ', text: 'It’s church, but the sermon is a bassline and somebody stole the pews. You come as you are and leave about nine pounds lighter. Let’s GO.' },
    toddler: { label: 'A delighted toddler', text: 'Everybody go wiggle-wiggle and nobody says stop and there’s NO shoes and you can spin around until you fall down. Best day of my whole life.' },
    scientist: { label: 'A skeptical scientist', text: 'Rhythmic entrainment, elevated heart rate, and social synchrony producing a measurable improvement in mood. Fine. Against my expectations, it works.' },
    grandma: { label: 'A mystic grandmother', text: 'Oh, sweetheart. It’s just the old thing — bodies and drums and letting the whole heavy day slide right off your shoulders. We’ve always done this.' },
    consultant: { label: 'A corporate consultant', text: 'Think of it as an unstructured, high-engagement wellness touchpoint that unlocks holistic synergy across the whole individual. Barefoot, though.' },
    genz: { label: 'A Gen-Z teen', text: 'ok so it’s giving silent rave but make it healing and everyone’s lowkey feral and somehow it’s the least problematic thing I’ve ever done??' },
  };

  const LOADING_ICONS = [
    'assets/icons/chakras.png',
    'assets/icons/eye-closed.png',
    'assets/icons/eye-icon.png',
    'assets/icons/eye-sun.png',
    'assets/icons/moon-eye.png',
    'assets/icons/moon-stars.png',
    'assets/icons/moon-sun.png',
  ];

  const rollBtn = document.getElementById('roll-dice-btn');
  const voiceLoadingEl = document.getElementById('voice-loading');
  const voiceReadyEl = document.getElementById('voice-ready');
  const voiceIconEl = document.getElementById('voice-icon');
  const voiceQuoteEl = document.getElementById('voice-quote');
  const voiceLabelEl = document.getElementById('voice-label');

  let currentVoice = 'poet';
  let voiceLoading = false;

  function renderVoice() {
    voiceQuoteEl.textContent = VOICES[currentVoice].text;
    voiceLabelEl.textContent = VOICES[currentVoice].label;
  }
  renderVoice();

  rollBtn.addEventListener('click', () => {
    if (voiceLoading) return;
    voiceLoading = true;
    rollBtn.disabled = true;
    voiceReadyEl.hidden = true;
    voiceLoadingEl.hidden = false;
    voiceIconEl.innerHTML = '';
    const icon = document.createElement('img');
    icon.src = LOADING_ICONS[Math.floor(Math.random() * LOADING_ICONS.length)];
    icon.alt = '';
    voiceIconEl.appendChild(icon);

    setTimeout(() => {
      const keys = Object.keys(VOICES).filter((k) => k !== currentVoice);
      currentVoice = keys[Math.floor(Math.random() * keys.length)];
      renderVoice();
      voiceLoading = false;
      rollBtn.disabled = false;
      voiceLoadingEl.hidden = true;
      voiceReadyEl.hidden = false;
    }, 2500);
  });

  // ---------- sticky nav scroll-spy ----------
  const SECTION_IDS = ['top', 'artists', 'about', 'location'];
  const navLinks = document.querySelectorAll('.nav-link[data-nav]');

  function updateActiveSection() {
    const line = window.innerHeight * 0.4;
    let current = SECTION_IDS[0];
    for (const id of SECTION_IDS) {
      const el = document.getElementById(id);
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (rect.top <= line) current = id; // last section whose top has passed the line wins
    }
    navLinks.forEach((link) => {
      link.classList.toggle('is-active', link.dataset.nav === current);
    });
  }

  window.addEventListener('scroll', updateActiveSection, { passive: true });
  window.addEventListener('resize', updateActiveSection, { passive: true });
  updateActiveSection();

  // ---------- nav shrinks once the page has scrolled past the hero ----------
  const navEl = document.querySelector('.nav');
  function updateNavCompact() {
    navEl.classList.toggle('is-compact', window.scrollY > 40);
  }
  window.addEventListener('scroll', updateNavCompact, { passive: true });
  updateNavCompact();

  // ---------- mobile nav menu (condenses .nav-links into a toggle button
  // + dropdown below 640px — see the matching CSS breakpoint) ----------
  const navToggle = document.getElementById('nav-toggle');
  const navLinksEl = document.getElementById('nav-links');
  const navToggleOpenIcon = navToggle.querySelector('.nav-toggle-icon--open');
  const navToggleCloseIcon = navToggle.querySelector('.nav-toggle-icon--close');

  // Toggling the `hidden` property (rather than the attribute directly)
  // doesn't work on <svg> elements in this browser — the property setter
  // silently fails to reflect to the actual attribute, so [hidden] never
  // matches and the element stays visible. Use the attribute methods
  // instead, which work correctly for SVG.
  function openNavMenu() {
    navLinksEl.classList.add('is-open');
    navToggle.setAttribute('aria-expanded', 'true');
    navToggle.setAttribute('aria-label', 'Close menu');
    navToggleOpenIcon.setAttribute('hidden', '');
    navToggleCloseIcon.removeAttribute('hidden');
  }

  function closeNavMenu() {
    navLinksEl.classList.remove('is-open');
    navToggle.setAttribute('aria-expanded', 'false');
    navToggle.setAttribute('aria-label', 'Open menu');
    navToggleOpenIcon.removeAttribute('hidden');
    navToggleCloseIcon.setAttribute('hidden', '');
  }

  navToggle.addEventListener('click', () => {
    if (navLinksEl.classList.contains('is-open')) closeNavMenu();
    else openNavMenu();
  });

  // Clicking a link both navigates and closes the menu.
  navLinksEl.querySelectorAll('.nav-link').forEach((link) => {
    link.addEventListener('click', closeNavMenu);
  });

  document.addEventListener('click', (e) => {
    if (!navLinksEl.classList.contains('is-open')) return;
    if (navLinksEl.contains(e.target) || navToggle.contains(e.target)) return;
    closeNavMenu();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && navLinksEl.classList.contains('is-open')) {
      closeNavMenu();
      navToggle.focus();
    }
  });

  // Resizing past the mobile breakpoint (e.g. rotating a tablet) shouldn't
  // leave the menu stuck open once it's no longer rendered as a dropdown.
  window.addEventListener('resize', () => {
    if (window.innerWidth > 640 && navLinksEl.classList.contains('is-open')) closeNavMenu();
  });

  revealAll(document.querySelectorAll('.section-eyebrow'));
  revealAll(document.querySelectorAll('.timeline-col'), 90);
  revealAll(document.querySelectorAll('.agreement-item'), 90);

  loadSchedule();
  loadDetails();
  loadAnnouncement();
})();
