import { escapeHtml } from "../record-format.mjs";

// ---- Cascading Japan address levels ----------------------------------------

export function createAreaLevelsController({ editor }) {
  let areasLoaded = false;
  let pendingHydrateRaw = null;

  function levelLabel(item) {
    return `${item.jp} ${item.en}`;
  }

  function fillDatalist(datalist, items) {
    // 用户 #2/#3: an "unknown" pick at every level (some contributed umbrellas can't
    // give an exact prefecture/city/ward), listed LAST at the bottom of the dropdown.
    // Picking it just stores "unknown" for that level; it matches no child, so deeper
    // levels stay hidden.
    datalist.innerHTML =
      items.map((item) => `<option value="${escapeHtml(levelLabel(item))}"></option>`).join("") +
      `<option value="unknown"></option>`;
  }

  async function loadAreas() {
    try {
      const response = await fetch("data/japan-areas.json", { cache: "force-cache" });
      const data = await response.json();
      const all = Array.isArray(data.prefectures) ? data.prefectures : [];
      // Float the most-used prefectures to the top, keep the rest in order.
      const priorityNames = ["Kyoto", "Tokyo", "Chiba", "Osaka"];
      const priority = priorityNames.map((en) => all.find((p) => p.en === en)).filter(Boolean);
      const rest = all.filter((p) => !priorityNames.includes(p.en));
      editor.areas = [...priority, ...rest];
      editor.prefByLabel = {};
      editor.areas.forEach((pref) => {
        editor.prefByLabel[levelLabel(pref)] = pref;
      });
      fillDatalist(editor.dl2, editor.areas);
      areasLoaded = true;
      if (pendingHydrateRaw && !editor.dirty) {
        const rawToReplay = pendingHydrateRaw;
        pendingHydrateRaw = null;
        hydrateLevels(rawToReplay);
      }
    } catch (error) {
      console.error("加载日本地址数据失败", error);
      editor.areas = [];
      editor.prefByLabel = {};
    }
  }

  function onLevel1Change() {
    const mode = editor.lvl1.value;
    editor.lvlOther.hidden = mode !== "other";
    const japan = mode === "japan";
    editor.lvl2.hidden = !japan;
    if (!japan) {
      editor.lvl3.hidden = true;
      editor.lvl4.hidden = true;
      return;
    }
    // Re-show child levels that already have a valid selection.
    const pref = editor.prefByLabel?.[editor.lvl2.value];
    editor.lvl3.hidden = !pref;
    const city = editor.cityByLabel?.[editor.lvl3.value];
    editor.lvl4.hidden = !(city && city.wards.length);
  }

  function populateCities(pref) {
    editor.cityByLabel = {};
    if (pref) {
      pref.cities.forEach((city) => {
        editor.cityByLabel[levelLabel(city)] = city;
      });
      fillDatalist(editor.dl3, pref.cities);
      editor.lvl3.hidden = false;
    } else {
      editor.dl3.replaceChildren();
      editor.lvl3.hidden = true;
    }
  }

  function populateWards(city) {
    editor.wardByLabel = {};
    if (city && city.wards.length) {
      city.wards.forEach((ward) => {
        editor.wardByLabel[levelLabel(ward)] = ward;
      });
      fillDatalist(editor.dl4, city.wards);
      editor.lvl4.hidden = false;
    } else {
      editor.dl4.replaceChildren();
      editor.lvl4.hidden = true;
    }
  }

  // Picking a prefecture opens the city dropdown (empty) for the user to choose — it
  // does NOT auto-pick a city. Auto-picking the first one silently fabricated a wrong
  // value (e.g. Tokyo → "Chiyoda Ward" the user never chose), which looked like the
  // next level was "stuck" and got saved as a wrong city (用户 bug).
  function onLevel2Change() {
    const pref = editor.prefByLabel?.[editor.lvl2.value];
    editor.lvl3.value = "";
    editor.lvl4.value = "";
    populateCities(pref); // shows the (empty) city dropdown when a prefecture is set
    populateWards(null); // ward stays hidden until a city that has wards is picked
  }

  // Picking a city opens the ward dropdown (empty) only if that city has wards — it
  // does NOT auto-pick a ward.
  function onLevel3Change() {
    const city = editor.cityByLabel?.[editor.lvl3.value];
    editor.lvl4.value = "";
    populateWards(city);
  }

  // Populate the level controls from a record's stored locationLevels (romaji).
  function hydrateLevels(raw) {
    pendingHydrateRaw = areasLoaded ? null : raw;
    const levels = Array.isArray(raw.locationLevels) ? raw.locationLevels : [];
    editor.lvl2.value = "";
    editor.lvl3.value = "";
    editor.lvl4.value = "";
    editor.lvlOther.value = "";

    const pref = (editor.areas || []).find((p) => p.en === levels[0]);
    if (levels.length === 1 && String(levels[0]).toLowerCase() === "unknown") {
      editor.lvl1.value = "unknown";
    } else if (pref) {
      editor.lvl1.value = "japan";
      editor.lvl2.value = levelLabel(pref);
      onLevel2Change();
      // A stored "unknown" at the city level (Tokyo → unknown) reloads as the literal
      // "unknown" pick; otherwise match the real city/ward.
      if (String(levels[1] || "").toLowerCase() === "unknown") {
        editor.lvl3.value = "unknown";
      } else {
        const city = pref.cities.find((c) => c.en === levels[1]);
        if (city) {
          editor.lvl3.value = levelLabel(city);
          onLevel3Change();
          if (String(levels[2] || "").toLowerCase() === "unknown") {
            editor.lvl4.value = "unknown";
          } else {
            const ward = city.wards.find((w) => w.en === levels[2]);
            if (ward) {
              editor.lvl4.value = levelLabel(ward);
            }
          }
        }
      }
    } else if (levels.length) {
      // Old / unmatched data → keep it as free "other" text.
      editor.lvl1.value = "other";
      editor.lvlOther.value = levels.join(", ");
    } else {
      editor.lvl1.value = "japan";
    }
    onLevel1Change();
  }

  // A level input reading literally "unknown" (the last option in every dropdown) is a
  // real, saved value meaning "known this far, unsure below" — NOT dropped (用户: unknown
  // 要能正常保存). A blank sub-level is simply omitted.
  function isUnknownLevel(value) {
    return String(value || "").trim().toLowerCase() === "unknown";
  }

  function collectLevelsForSave() {
    const mode = editor.lvl1.value;
    if (mode === "unknown") {
      return ["unknown"];
    }
    if (mode === "other") {
      const text = editor.lvlOther.value.trim();
      return text ? [text] : [];
    }
    const out = [];
    const v2 = editor.lvl2.value.trim();
    const pref = editor.prefByLabel?.[v2];
    if (pref) {
      out.push(pref.en);
      const v3 = editor.lvl3.value.trim();
      const city = editor.cityByLabel?.[v3];
      if (city) {
        out.push(city.en);
        const v4 = editor.lvl4.value.trim();
        const ward = editor.wardByLabel?.[v4];
        if (ward) {
          out.push(ward.en);
        } else if (!editor.lvl4.hidden && isUnknownLevel(v4)) {
          out.push("unknown"); // ward explicitly unknown
        }
      } else if (isUnknownLevel(v3)) {
        out.push("unknown"); // city explicitly unknown
      }
    } else if (isUnknownLevel(v2)) {
      out.push("unknown"); // prefecture explicitly unknown (same as lvl1 = Unknown)
    }
    return out;
  }

  return {
    loadAreas,
    onLevel1Change,
    onLevel2Change,
    onLevel3Change,
    hydrateLevels,
    collectLevelsForSave,
  };
}
