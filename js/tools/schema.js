/* Schema markup generator: a short form per type becomes a JSON-LD script block.
   Needed and suggested fields follow Google Search Central's structured data pages. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var typeEl = $("sc-type");
  if (!typeEl) return;
  var form = $("schema");
  var errorEl = $("sc-error");
  var outEl = $("sc-out");
  var copyEl = $("sc-copy");

  var CURRENCIES = [["NPR", "NPR (Nepali rupee)"], ["INR", "INR (Indian rupee)"], ["USD", "USD (US dollar)"],
    ["EUR", "EUR (Euro)"], ["GBP", "GBP (British pound)"], ["AUD", "AUD (Australian dollar)"],
    ["CAD", "CAD (Canadian dollar)"], ["JPY", "JPY (Japanese yen)"], ["AED", "AED (UAE dirham)"],
    ["QAR", "QAR (Qatari riyal)"], ["MYR", "MYR (Malaysian ringgit)"]];
  var DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  /* Each form is a list of rows, each row a list of fields.
     need: 1 = needed, 2 = worth adding. name: what to call it in the lists. */
  var IMAGE = { key: "image", label: "Picture address", name: "a picture", kind: "url", need: 2, hint: "e.g. https://example.com/photo.jpg" };
  var ADDRESS = [
    [{ key: "street", label: "Street or area", name: "the street or area", need: 1, hint: "e.g. Lakeside-6" },
      { key: "city", label: "City", name: "the city", need: 1, hint: "e.g. Pokhara" }],
    [{ key: "region", label: "Province or state", hint: "e.g. Gandaki" },
      { key: "postal", label: "Postal code", hint: "e.g. 33700" },
      { key: "country", label: "Country code", name: "the country code", need: 2, hint: "e.g. NP" }]
  ];

  var FORMS = {
    business: {
      legend: "About the business",
      rows: [
        [{ key: "name", label: "Business name", name: "the business name", need: 1, hint: "e.g. Himal Momo House" },
          { key: "kind", label: "Kind of business", kind: "select", options: [
            ["LocalBusiness", "Any business"], ["Restaurant", "Restaurant"], ["CafeOrCoffeeShop", "Cafe"],
            ["Bakery", "Bakery"], ["Store", "Shop"], ["GroceryStore", "Grocery shop"], ["ClothingStore", "Clothing shop"],
            ["ElectronicsStore", "Electronics shop"], ["Hotel", "Hotel"], ["BeautySalon", "Beauty salon"],
            ["HairSalon", "Hair salon"], ["ExerciseGym", "Gym"], ["MedicalClinic", "Clinic"], ["Dentist", "Dentist"],
            ["Pharmacy", "Pharmacy"], ["TravelAgency", "Travel agency"], ["AutoRepair", "Vehicle repair"],
            ["RealEstateAgent", "Property agent"], ["AccountingService", "Accountant"], ["LegalService", "Legal service"]] }]
      ].concat(ADDRESS, [
        [{ key: "phone", label: "Phone, with country code", name: "a phone number", need: 2, hint: "e.g. +977 61 555555" },
          { key: "url", label: "Website", name: "the website", kind: "url", need: 2, hint: "e.g. https://example.com" }],
        [IMAGE, { key: "price", label: "Price range", hint: "e.g. Rs. 200 - 800" }],
        [{ key: "days", label: "Open on", kind: "days", name: "opening hours", need: 2 }],
        [{ key: "opens", label: "Opens at", kind: "time" }, { key: "closes", label: "Closes at", kind: "time" }]
      ])
    },
    article: {
      legend: "About the article",
      rows: [
        [{ key: "headline", label: "Headline", name: "the headline", need: 1, hint: "e.g. How to make momo at home" }],
        [{ key: "kind", label: "Kind of article", kind: "select", options: [
          ["Article", "Article"], ["BlogPosting", "Blog post"], ["NewsArticle", "News story"]] },
          { key: "authorType", label: "Written by", kind: "select", options: [["Person", "A person"], ["Organization", "A company or group"]] }],
        [{ key: "author", label: "Author name", name: "the author", need: 2, hint: "e.g. Asha Tamang" },
          { key: "authorUrl", label: "Page about the author", name: "a page about the author", kind: "url", need: 2, hint: "e.g. https://example.com/asha" }],
        [{ key: "published", label: "First published", name: "the date published", kind: "date", need: 2 },
          { key: "modified", label: "Last changed", kind: "date" }],
        [IMAGE, { key: "url", label: "Address of the article", kind: "url", hint: "e.g. https://example.com/momo" }],
        [{ key: "publisher", label: "Website or publisher name", hint: "e.g. Example Kitchen" },
          { key: "description", label: "Short summary", hint: "e.g. A simple recipe in 8 steps" }]
      ]
    },
    faq: { label: "Questions and answers", list: "Question", min: 1, add: "Add a question", rows: [
      [{ key: "q", label: "Question", hint: "e.g. Do you deliver?" }],
      [{ key: "a", label: "Answer", kind: "area", hint: "e.g. Yes, anywhere inside the Ring Road." }]
    ] },
    product: {
      legend: "About the product",
      rows: [
        [{ key: "name", label: "Product name", name: "the product name", need: 1, hint: "e.g. Pashmina shawl" },
          { key: "brand", label: "Brand", hint: "e.g. Himal Weaves" }],
        [{ key: "description", label: "Short description", kind: "area", name: "a description", need: 2, hint: "e.g. Hand-woven shawl, 200 x 70 cm" }],
        [IMAGE, { key: "url", label: "Address of the page", kind: "url", hint: "e.g. https://example.com/shawl" }],
        [{ key: "price", label: "Price", kind: "number", hint: "e.g. 4,500" },
          { key: "currency", label: "Currency", kind: "select", options: CURRENCIES },
          { key: "stock", label: "In stock?", kind: "select", options: [["", "Do not say"], ["InStock", "In stock"],
            ["OutOfStock", "Out of stock"], ["PreOrder", "Pre-order"], ["LimitedAvailability", "Only a few left"]] }],
        [{ key: "sku", label: "Product code", hint: "e.g. SH-204" },
          { key: "rating", label: "Average rating, 1 to 5", kind: "number", hint: "e.g. 4.6" },
          { key: "reviews", label: "Number of reviews", kind: "number", hint: "e.g. 38" }]
      ]
    },
    event: {
      legend: "About the event",
      rows: [
        [{ key: "name", label: "Event name", name: "the event name", need: 1, hint: "e.g. Kathmandu Jazz Night" },
          { key: "status", label: "Is it going ahead?", kind: "select", options: [["EventScheduled", "Yes, as planned"],
            ["EventRescheduled", "Moved to a new date"], ["EventPostponed", "Postponed, no date yet"], ["EventCancelled", "Cancelled"]] }],
        [{ key: "startDate", label: "Start date", name: "the start date", kind: "date", need: 1 },
          { key: "startTime", label: "Start time", kind: "time" }],
        [{ key: "endDate", label: "End date", name: "when it ends", kind: "date", need: 2 },
          { key: "endTime", label: "End time", kind: "time" }],
        [{ key: "venue", label: "Venue name", name: "the venue name", need: 2, hint: "e.g. City Hall" }]
      ].concat(ADDRESS, [
        [{ key: "description", label: "Short description", kind: "area", name: "a description", need: 2, hint: "e.g. Three local bands and food stalls" }],
        [IMAGE, { key: "organizer", label: "Organiser", name: "the organiser", need: 2, hint: "e.g. Valley Music Club" }],
        [{ key: "performer", label: "Performer", hint: "e.g. The Hill Quartet" },
          { key: "tickets", label: "Ticket page", kind: "url", hint: "e.g. https://example.com/tickets" }],
        [{ key: "price", label: "Ticket price (0 if free)", kind: "number", hint: "e.g. 500" },
          { key: "currency", label: "Currency", kind: "select", options: CURRENCIES }]
      ])
    },
    person: {
      legend: "About the person",
      rows: [
        [{ key: "name", label: "Full name", name: "the name", need: 1, hint: "e.g. Asha Tamang" },
          { key: "job", label: "Job title", name: "a job title", need: 2, hint: "e.g. Photographer" }],
        [{ key: "works", label: "Works for", hint: "e.g. Himal Studio" },
          { key: "url", label: "Website or profile page", name: "a website or profile page", kind: "url", need: 2, hint: "e.g. https://example.com/asha" }],
        [IMAGE, { key: "description", label: "Short introduction", hint: "e.g. Wedding photographer in Patan" }],
        [{ key: "same", label: "Social profile links, one per line", kind: "area", hint: "e.g. https://www.linkedin.com/in/asha" }]
      ]
    },
    breadcrumb: { label: "Steps from the home page to this page", list: "Step", min: 2, add: "Add a step", rows: [
      [{ key: "name", label: "Name people see", hint: "e.g. Home" },
        { key: "url", label: "Page address", kind: "url", hint: "e.g. https://example.com/" }]
    ] }
  };

  // Building the form ------------------------------------------------------

  var uid = 0;
  var typing = null;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }

  function makeField(f, controls) {
    var box = el("div", "field");
    var id = "sc-f" + (++uid);
    if (f.kind === "days") {
      var title = el("span", "field__label", f.label);
      title.id = id;
      var chips = el("div", "chips");
      chips.setAttribute("role", "group");
      chips.setAttribute("aria-labelledby", id);
      controls[f.key] = DAYS.map(function (d) {
        var label = el("label", "chip");
        var input = el("input");
        input.type = "checkbox";
        input.value = d;
        label.appendChild(input);
        label.appendChild(el("span", "", d.slice(0, 3)));
        chips.appendChild(label);
        return input;
      });
      box.appendChild(title);
      box.appendChild(chips);
      return box;
    }
    var label = el("label", "", f.label);
    label.setAttribute("for", id);
    var c;
    if (f.kind === "select") {
      c = el("select");
      f.options.forEach(function (o) {
        var opt = el("option", "", o[1]);
        opt.value = o[0];
        c.appendChild(opt);
      });
    } else if (f.kind === "area") {
      c = el("textarea");
      c.style.minHeight = "90px";
    } else {
      c = el("input");
      c.type = f.kind === "date" || f.kind === "time" ? f.kind : "text";
      c.autocomplete = "off";
      if (f.kind === "url") { c.inputMode = "url"; c.spellcheck = false; c.setAttribute("autocapitalize", "off"); }
      if (f.kind === "number") c.inputMode = "decimal";
    }
    c.id = id;
    if (f.hint) c.placeholder = f.hint;
    controls[f.key] = c;
    box.appendChild(label);
    box.appendChild(c);
    return box;
  }

  function addRows(parent, rows, controls) {
    rows.forEach(function (row) {
      if (row.length === 1) {
        parent.appendChild(makeField(row[0], controls));
        return;
      }
      var line = el("div", "field-row");
      row.forEach(function (f) { line.appendChild(makeField(f, controls)); });
      parent.appendChild(line);
    });
  }

  var panels = {};

  function buildPanel(type) {
    var def = FORMS[type];
    var box = el("fieldset");
    var panel = { box: box, def: def, controls: {}, items: [] };
    panels[type] = panel;
    if (!def.list) {
      box.appendChild(el("legend", "", def.legend));
      addRows(box, def.rows, panel.controls);
      return panel;
    }
    box.setAttribute("aria-label", def.label);
    var actions = el("div", "tool__actions");
    var add = el("button", "btn btn--sm btn--ghost", def.add);
    add.type = "button";
    add.addEventListener("click", function () {
      var item = addItem(panel);
      item.controls[def.rows[0][0].key].focus();
      update();
    });
    actions.appendChild(add);
    box.appendChild(actions);
    panel.actions = actions;
    panel.add = add;
    for (var i = 0; i < def.min; i++) addItem(panel);
    return panel;
  }

  function addItem(panel) {
    var def = panel.def;
    var item = { box: el("fieldset"), legend: el("legend"), controls: {} };
    item.box.appendChild(item.legend);
    addRows(item.box, def.rows, item.controls);
    item.remove = el("button", "copy-btn", "Remove");
    item.remove.type = "button";
    item.remove.addEventListener("click", function () {
      panel.items.splice(panel.items.indexOf(item), 1);
      panel.box.removeChild(item.box);
      renumber(panel);
      panel.add.focus();
      update();
    });
    item.box.appendChild(item.remove);
    panel.items.push(item);
    panel.box.insertBefore(item.box, panel.actions);
    renumber(panel);
    return item;
  }

  function renumber(panel) {
    panel.items.forEach(function (item, i) {
      item.legend.textContent = panel.def.list + " " + (i + 1);
      item.remove.hidden = panel.items.length <= panel.def.min;
      item.remove.setAttribute("aria-label", "Remove " + panel.def.list.toLowerCase() + " " + (i + 1));
    });
  }

  // Reading it ---------------------------------------------------------------

  // Full web address, adding https:// if it was left off. null if it is not one.
  function webUrl(s) {
    if (/\s/.test(s)) return null;
    if (!/^https?:\/\//i.test(s)) {
      if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s) || /^(mailto|tel|javascript|data|file):/i.test(s)) return null;
      s = "https://" + s;
    }
    try {
      var u = new URL(s);
      return /^[^.]+(\.[^.]+)+$/.test(u.hostname) ? u.href : null;
    } catch (e) {
      return null;
    }
  }

  function fieldsOf(def) {
    return def.rows.reduce(function (all, row) { return all.concat(row); }, []);
  }

  // Values of one set of controls. Anything unreadable is "" and reported in errors.
  function read(def, controls, errors, prefix) {
    var v = { started: false };
    fieldsOf(def).forEach(function (f) {
      var c = controls[f.key];
      if (f.kind === "days") {
        v[f.key] = c.filter(function (x) { return x.checked; }).map(function (x) { return x.value; });
        if (v[f.key].length) v.started = true;
        return;
      }
      var s = c.value.trim();
      v[f.key] = s;
      if (f.kind === "select") return;
      var quiet = c === typing;
      // A half-typed date or time reads as empty and is not a mistake until the person moves on.
      if (c.validity && c.validity.badInput) {
        v.started = true;
        if (!quiet) errors.push(prefix + f.label + ": fill in every part, or clear it.");
        return;
      }
      if (!s) return;
      v.started = true;
      if (f.kind === "url") {
        v[f.key] = webUrl(s) || "";
        if (!v[f.key] && !quiet) errors.push(prefix + f.label + ": use a full web address, such as https://example.com/page.");
      } else if (f.kind === "number") {
        var n = s.replace(/[,\s]/g, "").replace(/^(rs\.?|npr|[$€£₹])/i, "");
        v[f.key] = /^(\d+\.?\d*|\.\d+)$/.test(n) ? parseFloat(n) : "";
        if (v[f.key] === "" && !quiet) errors.push(prefix + f.label + ": use a number only, such as 1500.");
      }
    });
    return v;
  }

  // Drops empty parts, and objects left with nothing but their type.
  function clean(x) {
    if (Array.isArray(x)) {
      var list = x.map(clean).filter(function (y) { return y !== undefined; });
      return list.length ? list : undefined;
    }
    if (x && typeof x === "object") {
      var out = {};
      var real = 0;
      Object.keys(x).forEach(function (k) {
        var y = clean(x[k]);
        if (y === undefined) return;
        out[k] = y;
        // An event's status is a setting, not something the person has filled in.
        if (k !== "@type" && k !== "eventStatus") real++;
      });
      return real ? out : undefined;
    }
    return x === "" || x === null || x === undefined ? undefined : x;
  }

  function address(v) {
    return { "@type": "PostalAddress", streetAddress: v.street, addressLocality: v.city,
      addressRegion: v.region, postalCode: v.postal, addressCountry: /^[a-z]{2}$/i.test(v.country) ? v.country.toUpperCase() : v.country };
  }

  // An offer only makes sense with a price. 0 is a real price.
  function offer(v, extra) {
    if (v.price === "") return undefined;
    var o = { "@type": "Offer", price: v.price, priceCurrency: v.currency };
    Object.keys(extra).forEach(function (k) { o[k] = extra[k]; });
    return o;
  }

  /* Each builder returns the object to write. It can add to
     c.errors, c.need (still needed) and c.extra (worth adding). */
  var BUILD = {
    business: function (v, c) {
      var all = v.days.length && v.opens && v.closes;
      if (!all && (v.days.length || v.opens || v.closes)) {
        c.need.push("opening hours in full (days, opening time and closing time)");
      } else if (!all) {
        c.extra.push("opening hours");
      }
      return { "@type": v.kind, name: v.name, image: v.image, url: v.url, telephone: v.phone, priceRange: v.price,
        address: address(v),
        openingHoursSpecification: all ? { "@type": "OpeningHoursSpecification", dayOfWeek: v.days, opens: v.opens, closes: v.closes } : undefined };
    },
    article: function (v, c) {
      if (v.published && v.modified && v.modified < v.published) {
        c.errors.push("The last changed date is before the date it was first published.");
      }
      return { "@type": v.kind, headline: v.headline, description: v.description, image: v.image,
        datePublished: v.published, dateModified: v.modified,
        author: v.author ? { "@type": v.authorType, name: v.author, url: v.authorUrl } : undefined,
        publisher: { "@type": "Organization", name: v.publisher }, mainEntityOfPage: v.url };
    },
    product: function (v, c) {
      var rated = v.rating !== "" && v.reviews !== "";
      if (v.rating !== "" && (v.rating < 1 || v.rating > 5)) {
        c.errors.push("The average rating should be from 1 to 5.");
        rated = false;
      }
      if (v.reviews !== "" && (v.reviews < 1 || v.reviews % 1)) {
        c.errors.push("The number of reviews should be a whole number, 1 or more.");
        rated = false;
      }
      if ((v.rating === "") !== (v.reviews === "")) {
        c.need.push(v.rating === "" ? "the average rating to go with the reviews" : "the number of reviews to go with the rating");
      }
      if (v.price === "" && !rated) c.need.push("a price, or a rating with its number of reviews");
      else if (v.price === "") c.extra.push("a price");
      return { "@type": "Product", name: v.name, image: v.image, description: v.description, sku: v.sku,
        brand: { "@type": "Brand", name: v.brand },
        url: v.url,
        offers: offer(v, { availability: v.stock && "https://schema.org/" + v.stock, url: v.url }),
        aggregateRating: rated ? { "@type": "AggregateRating", ratingValue: v.rating, reviewCount: v.reviews } : undefined };
    },
    event: function (v, c) {
      function when(d, t) { return d ? d + (t ? "T" + (t.length === 5 ? t + ":00" : t) : "") : ""; }
      var endDay = v.endDate || (v.endTime ? v.startDate : "");
      var start = when(v.startDate, v.startTime);
      var end = when(endDay, v.endTime);
      var timed = v.startTime && v.endTime;
      if (start && end && (timed ? end < start : endDay < v.startDate)) {
        c.errors.push("The event ends before it starts. Check the dates and times.");
      }
      if (endDay) c.extra = c.extra.filter(function (x) { return x !== "when it ends"; });
      if (v.tickets && v.price === "") c.extra.push("the ticket price, so the ticket page can be included");
      return { "@type": "Event", name: v.name, description: v.description, image: v.image, startDate: start, endDate: end,
        eventStatus: "https://schema.org/" + v.status,
        location: { "@type": "Place", name: v.venue, address: address(v) },
        organizer: { "@type": "Organization", name: v.organizer },
        performer: v.performer ? { "@type": "PerformingGroup", name: v.performer } : undefined,
        offers: offer(v, { url: v.tickets }) };
    },
    person: function (v, c) {
      var links = [];
      v.same.split(/\r?\n/).forEach(function (line, i) {
        line = line.trim();
        if (!line) return;
        var u = webUrl(line);
        if (u) links.push(u);
        else if (typing !== panels.person.controls.same) {
          c.errors.push("Social profile links, line " + (i + 1) + ": use a full web address.");
        }
      });
      return { "@type": "Person", name: v.name, jobTitle: v.job, description: v.description, image: v.image, url: v.url,
        worksFor: { "@type": "Organization", name: v.works }, sameAs: links };
    }
  };

  var BUILD_LIST = {
    faq: function (items, c) {
      var list = [];
      items.forEach(function (v, i) {
        if (v.q && v.a) {
          list.push({ "@type": "Question", name: v.q, acceptedAnswer: { "@type": "Answer", text: v.a } });
        } else if (v.q || v.a) {
          c.need.push((v.q ? "an answer to" : "the text of") + " question " + (i + 1));
        }
      });
      return { "@type": "FAQPage", mainEntity: list };
    },
    breadcrumb: function (items, c) {
      var list = [];
      var last = -1;
      items.forEach(function (v, i) { if (v.started) last = i; });
      items.forEach(function (v, i) {
        if (!v.started) return;
        if (!v.name) c.need.push("a name for step " + (i + 1));
        if (!v.url && i !== last) c.need.push("an address for step " + (i + 1));
        if (v.name) list.push({ "@type": "ListItem", position: list.length + 1, name: v.name, item: v.url });
      });
      if (list.length < 2) c.need.push("at least two steps with names");
      return { "@type": "BreadcrumbList", itemListElement: list };
    }
  };

  function listLine(title, words) {
    var line = document.createDocumentFragment();
    line.appendChild(el("strong", "", title));
    line.appendChild(document.createTextNode(" " + words.join(", ") + "."));
    return line;
  }

  function update() {
    var type = typeEl.value;
    var panel = panels[type];
    var c = { errors: [], need: [], extra: [] };
    var started;
    var data;

    if (panel.def.list) {
      var items = panel.items.map(function (item, i) {
        return read(panel.def, item.controls, c.errors, panel.def.list + " " + (i + 1) + ", ");
      });
      started = items.some(function (v) { return v.started; });
      data = BUILD_LIST[type](items, c);
    } else {
      var v = read(panel.def, panel.controls, c.errors, "");
      started = v.started;
      fieldsOf(panel.def).forEach(function (f) {
        if (f.need && f.kind !== "days" && v[f.key] === "") (f.need === 1 ? c.need : c.extra).push(f.name);
      });
      data = BUILD[type](v, c);
    }

    var missEl = $("sc-missing");
    missEl.textContent = "";
    errorEl.textContent = "";
    outEl.value = "";
    copyEl.disabled = true;
    if (!started) return;

    c.errors.forEach(function (text, i) {
      if (i) errorEl.appendChild(document.createElement("br"));
      errorEl.appendChild(document.createTextNode(text));
    });
    if (c.need.length) missEl.appendChild(listLine("Still needed:", c.need));
    if (c.need.length && c.extra.length) missEl.appendChild(document.createElement("br"));
    if (c.extra.length) missEl.appendChild(listLine("Worth adding:", c.extra));

    data = clean(data);
    if (!data) return;
    var full = { "@context": "https://schema.org" };
    Object.keys(data).forEach(function (k) { full[k] = data[k]; });
    // With every < written as <, no text can close the script tag early.
    outEl.value = '<script type="application/ld+json">\n' +
      JSON.stringify(full, null, 2).replace(/</g, "\\u003c") + "\n</script>";
    copyEl.disabled = false;
  }

  function show() {
    typing = null;
    Object.keys(panels).forEach(function (k) {
      if (panels[k].box.parentNode) form.removeChild(panels[k].box);
    });
    form.insertBefore((panels[typeEl.value] || buildPanel(typeEl.value)).box, errorEl);
    update();
  }

  form.addEventListener("input", function (e) {
    if (e.target === typeEl) return;
    typing = e.inputType && /^insertFrom(Paste|Drop)/.test(e.inputType) ? null : e.target;
    update();
  });
  form.addEventListener("focusout", function () {
    if (!typing) return;
    typing = null;
    update();
  });
  typeEl.addEventListener("change", show);

  $("sc-clear").addEventListener("click", function () {
    var type = typeEl.value;
    form.removeChild(panels[type].box);
    delete panels[type];
    show();
    var first = panels[type].box.querySelector("input, textarea");
    if (first) first.focus();
  });

  copyEl.addEventListener("click", function () {
    function done() {
      copyEl.textContent = "Copied";
      setTimeout(function () { copyEl.textContent = "Copy code"; }, 1500);
    }
    function fallback() {
      outEl.focus();
      outEl.select();
      try {
        if (document.execCommand("copy")) done();
      } catch (e) { /* the text stays selected so the person can copy it */ }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(outEl.value).then(done, fallback);
    } else {
      fallback();
    }
  });

  show();
})();
