// 地图标点渲染、手工集合展开/收起、自动聚合与相关过渡动画控制器
import { hasCoordinates } from "./record-format.mjs";
import { markerCategory } from "./marker-icons.mjs";
import {
  DEFAULT_AUTO_MARKER_CLUSTER_MAX_ZOOM,
  autoClusterMarkerItems,
  autoMarkerGroupFocusTarget,
} from "./auto-marker-groups.mjs";
import {
  groupMarkerItems,
  markerGroupIdForSelection,
  includeExpandedMarkerGroupMembers,
  markerGroupCenter,
  markerGroupFocusHandoffPoint,
  markerGroupPositionFor,
  markerGroupSettingsFor,
  markerGroupNameFor,
  shouldCancelMarkerGroupCameraAnimation,
  shouldStopMarkerGroupPreview,
  shouldCloseFocusBeforeMarkerGroupExpansion,
  nextExpandedMarkerGroup,
  areExpandedMarkerGroupMembersOutOfView,
  updateMarkerGroupSettings,
} from "./marker-groups.mjs";

const AUTO_MARKER_CLUSTER_RADIUS = 64;

export function createMapMarkersController({
  state,
  els,
  isMobileViewport,
  getSiteSettings,
  ensureSiteSettings,
  getLocalEditor,
  getMapLegendHint,
  filteredUmbrellas,
  persistSiteSettings,
  activeMarkerSettings,
  markerVisualForItem,
  markerIcon,
  setMarkerVisual,
  markerZIndex,
  stopMarkerIconAnimation,
  closeMobileMapMenus,
  closeMapSearchPopover,
  closeFocusMode,
  selectUmbrella,
  getWorldProjection,
  getLatLngScreenPoint,
  getMapCenterScreenPoint,
  getFocusTargetScreenPoint,
  currentFocusMaskScreenPoint,
  setFocusMaskCenter,
  animateMarkerToFocus,
  stopEntryZoom,
  defaultBlurSettings,
  renderFocusApproxLabel,
  revealApproxLabel,
}) {
  function renderMapMarkers(items) {
    if (!state.googleReady) {
      return;
    }
    // 欢迎页（未点击 Enter）或工作台「欢迎页模糊」实时预览时，不渲染地图标点，进入后再加载。
    if (!document.body.classList.contains("is-entered") || state.welcomeBlurOpen) {
      items = [];
    }

    // Search filters the sidebar and result count, but an opened collection must
    // still reveal every member on the map at its own coordinates.
    const expandedGroupId = state.markerGroupExpanded.values().next().value || null;
    const mapItems = includeExpandedMarkerGroupMembers(items, state.umbrellas, expandedGroupId);
    // Hide categories switched off in the map filter (item 6/15/16). 用户 #3: the
    // filter now applies in edit mode too, so you can narrow the map while editing.
    const allVisible = mapItems
      .filter(hasCoordinates)
      .filter((item) => state.markerFilter[markerCategory(item)] !== false);
    const groups = groupMarkerItems(allVisible);
    const collapsedGroups = new Map(
      [...groups.entries()].filter(([groupId, members]) =>
        members.length > 1 && !state.editMode && !state.markerGroupExpanded.has(groupId),
      ),
    );
    const groupMarkerGroups = new Map(
      [...groups.entries()].filter(([groupId, members]) =>
        members.length > 1 && (state.editMode || !state.markerGroupExpanded.has(groupId)),
      ),
    );
    const manualGroupCandidates = [...groupMarkerGroups.entries()].map(([groupId, members]) => {
      const coordinates = markerGroupPositionFor(members, siteMarkerGroupSettingsFor(groupId));
      if (!coordinates) return null;
      return {
        id: `manual:${groupId}`,
        markerGroupId: groupId,
        manualCollection: true,
        recordCount: members.length,
        locationLevels: sharedLocationLevels(members),
        coordinates,
        recordItems: members,
      };
    }).filter(Boolean);
    const manualGroupMemberIds = new Set([...groups.values()]
      .filter((members) => members.length > 1)
      .flatMap((members) => members.map((item) => item.id)),
    );
    const autoCandidates = [
      ...allVisible
        .filter((item) => !manualGroupMemberIds.has(item.id))
        .map((item) => item.markerGroupId ? { ...item, markerGroupId: "" } : item),
      ...manualGroupCandidates,
    ];
    const autoGroups = state.editMode || !getWorldProjection() ? [] : autoClusterMarkerItems(
      autoCandidates,
      (item) => getLatLngScreenPoint(new google.maps.LatLng(item.coordinates.lat, item.coordinates.lng)),
      {
        zoom: state.map.getZoom(),
        maxZoom: autoMarkerClusterMaxZoom(),
        radius: AUTO_MARKER_CLUSTER_RADIUS,
      },
    );
    const autoGroupEntities = autoGroups.flatMap(flattenAutoGroupEntities);
    const autoGroupedRecordIds = new Set(autoGroupEntities.flatMap((member) =>
      member.manualCollection ? member.recordItems.map((item) => item.id) : [member.id],
    ));
    const autoGroupedManualGroupIds = new Set(autoGroupEntities
      .filter((member) => member.manualCollection)
      .map((member) => member.markerGroupId),
    );
    const collapsedMemberIds = new Set([
      ...[...collapsedGroups.values()].flat().map((item) => item.id),
      ...autoGroupedRecordIds,
    ]);
    const visible = allVisible.filter((item) => !collapsedMemberIds.has(item.id));
    const visibleIds = new Set(visible.map((item) => item.id));

    // Markers are UPDATED in place, never torn down + recreated wholesale: a full
    // rebuild blanked every pin for a frame, so clicking a pin made it blink/jump
    // right as the focus animation started (用户 T1/T3). Only pins that actually
    // disappeared (filtered out / deleted) are removed.
    state.markers.forEach((marker, id) => {
      if (!visibleIds.has(id)) {
        stopMarkerIconAnimation(id);
        state.markerVisualStates.delete(id);
        marker.setMap(null);
        state.markers.delete(id);
      }
    });

    const activeGroupIds = new Set([...groupMarkerGroups.keys()].filter((groupId) => !autoGroupedManualGroupIds.has(groupId)));
    state.markerGroupMarkers.forEach((marker, groupId) => {
      if (!activeGroupIds.has(groupId)) {
        marker.setMap(null);
        state.markerGroupMarkers.delete(groupId);
      }
    });

    let hadAutoClusterRemoved = false;
    const activeAutoGroupIds = new Set(autoGroups.map((group) => group.id));
    state.autoMarkerGroupMarkers.forEach((marker, groupId) => {
      if (!activeAutoGroupIds.has(groupId)) {
        hadAutoClusterRemoved = true;
        state.autoMarkerGroupMarkers.delete(groupId);
        fadeOutAndRemoveMarker(marker, 180);
      }
    });

    visible.forEach((item) => {
      const visual = markerVisualForItem(item);
      const icon = markerIcon(visual);
      const displayPosition = (state.editMode && state.pendingCoords[item.id]) || item.coordinates;
      const existing = state.markers.get(item.id);
      if (existing) {
        const pos = existing.getPosition();
        if (!pos || pos.lat() !== displayPosition.lat || pos.lng() !== displayPosition.lng) {
          existing.setPosition(displayPosition);
        }
        const draggable = Boolean(state.editMode && state.editingId === item.id);
        const draggableChanged = existing.getDraggable() !== draggable;
        if (draggableChanged) {
          existing.setDraggable(draggable);
        }
        setMarkerVisual(existing, item, { force: draggableChanged });
        const nextZIndex = markerZIndex(item);
        if (existing.getZIndex() !== nextZIndex) {
          existing.setZIndex(nextZIndex);
        }
        return;
      }

      const id = item.id;
      const marker = new google.maps.Marker({
        map: state.map,
        position: displayPosition,
        title: id,
        icon,
        // Explicit, latitude-based z-order: overlapping pins (e.g. 8680 / aaa(1))
        // must never swap front-to-back while zooming — with a DISTINCT zIndex per pin
        // the canvas renderer draws them in a fixed order, so close pairs never flicker.
        zIndex: markerZIndex(item),
        draggable: Boolean(state.editMode && state.editingId === item.id),
        // 用户 T3 (v122): OPTIMIZED markers (the default) are painted on the map's own
        // canvas, so during the focus zoom-in animation they move in perfect lockstep
        // with the tiles. `optimized:false` DOM markers lagged the camera by a frame
        // (Google re-projects their left/top out of sync with the tile transform),
        // which is what made a pin visibly "drop" then settle when opened (8665/8755/
        // 8766). The distinct zIndex above keeps the canvas order stable = no flicker.
      });
      state.markerVisualStates.set(id, visual);
      if (hadAutoClusterRemoved && (!expandedGroupId || item.markerGroupId !== expandedGroupId)) {
        animateMarkerPopIn(marker, 0);
      }

      // Handlers look the item up fresh by id — the marker now outlives data edits
      // (in-place updates above), so a captured `item` object could go stale.
      const liveItem = () => state.umbrellas.find((entry) => entry.id === id);
      marker.addListener("click", (event) => {
        event.domEvent?.stopPropagation?.();
        // A drag often fires a trailing click — ignore it so it can't reopen the
        // editor and wipe the just-dragged coordinates.
        if (performance.now() < (state.suppressMarkerClickUntil || 0)) {
          return;
        }
        // 若集合正在播放收起动画，立即中止并恢复成员标点位置与不透明度，避免被拖回中心。
        if (state.markerGroupCollapsing || state.markerGroupBurstFrame) {
          cancelMarkerGroupBurstAnimation();
          state.markers.forEach((m, markerId) => {
            const entry = state.umbrellas.find((u) => u.id === markerId);
            if (entry && hasCoordinates(entry)) {
              const displayPos = (state.editMode && state.pendingCoords[markerId]) || entry.coordinates;
              m.setPosition(displayPos);
            }
            m.setOpacity(1);
          });
        }
        closeMobileMapMenus();
        closeMapSearchPopover();
        const focusMaskHandoffStartPoint = markerGroupFocusHandoffPoint(
          state.markerGroupFocusId,
          els.mapCanvas.getBoundingClientRect(),
        );
        const currentGroupId = liveItem()?.markerGroupId || "";
        applyExpandedMarkerGroupAction(currentGroupId
          ? { type: "member-click", groupId: currentGroupId }
          : { type: "other-marker-click" });
        if (state.editMode) {
          getLocalEditor()?.openEditor(id);
          return;
        }
        state.ignoreFocusCloseUntil = performance.now() + 180;
        // #5: clicking the already-focused marker again (after panning/zooming it
        // out of the clear circle) re-centres it instead of doing nothing.
        if (state.focusMarkerId === id) {
          state.focusPositionedId = null;
        }
        selectUmbrella(id, { focus: true, focusMaskHandoffStartPoint, showGestureTip: true });
      });
      marker.addListener("dragstart", () => {
        getLocalEditor()?.onMarkerDragStart(id);
      });
      marker.addListener("dragend", (event) => {
        state.suppressMarkerClickUntil = performance.now() + 500;
        const lat = event.latLng?.lat();
        const lng = event.latLng?.lng();
        const coords = typeof lat === "number" && typeof lng === "number" ? { lat, lng } : null;
        getLocalEditor()?.onMarkerDragEnd(id, coords);
      });
      marker.addListener("mouseover", () => {
        const it = liveItem();
        if (it) {
          setMarkerVisual(marker, it, { hover: true });
        }
      });
      marker.addListener("mouseout", () => {
        const it = liveItem();
        if (it) {
          setMarkerVisual(marker, it);
        }
      });
      state.markers.set(id, marker);
    });

    groupMarkerGroups.forEach((members, groupId) => {
      if (!autoGroupedManualGroupIds.has(groupId)) renderMarkerGroupMarker(groupId, members);
    });
    autoGroups.forEach(renderAutoMarkerGroupMarker);

    if (state.suppressNextFit) {
      state.suppressNextFit = false;
    }
  }

  function renderMarkerGroupMarker(groupId, members, { hover = false } = {}) {
    if (!Array.isArray(members) || !members.length) return;
    const center = markerGroupPositionFor(members, siteMarkerGroupSettingsFor(groupId));
    if (!center) return;
    const representative = members[0];
    const countText = members.length > 99 ? "99+" : String(Math.max(0, members.length));
    const visual = {
      category: "own",
      stateKey: "normal",
      hover,
      flagColor: "",
      partColors: activeMarkerSettings().markerGroupStyle,
      countText,
    };
    const groupIcon = markerIcon(visual);
    const groupName = siteMarkerGroupName(groupId, representative.markerGroupName || groupId, null, "en");
    const existing = state.markerGroupMarkers.get(groupId);
    if (existing) {
      existing.setPosition(center);
      existing.setIcon(groupIcon);
      existing.setLabel(null);
      existing.setTitle(`${groupName} · ${members.length}`);
      existing.setDraggable(state.editMode);
      return;
    }
    const marker = new google.maps.Marker({
      map: state.map,
      position: center,
      title: `${groupName} · ${members.length}`,
      icon: groupIcon,
      zIndex: markerZIndex(representative) + 1,
      optimized: false,
      draggable: state.editMode,
    });
    const refreshGroupHover = (isHovered) => {
      if (!state.markerGroupMarkers.has(groupId)) return;
      const currentMembers = filteredUmbrellas()
        .filter((item) => item.markerGroupId === groupId && hasCoordinates(item))
        .filter((item) => state.markerFilter[markerCategory(item)] !== false);
      if (!currentMembers.length) return;
      renderMarkerGroupMarker(groupId, currentMembers, { hover: isHovered });
    };
    marker.addListener("click", (event) => {
      event.domEvent?.stopPropagation?.();
      closeMobileMapMenus();
      closeMapSearchPopover();
      const currentMembers = filteredUmbrellas()
        .filter((item) => item.markerGroupId === groupId && hasCoordinates(item))
        .filter((item) => state.markerFilter[markerCategory(item)] !== false);
      if (state.editMode) {
        getLocalEditor()?.openMarkerGroupEditor(groupId);
        return;
      }
      const nextGroupId = nextExpandedMarkerGroup(state.markerGroupExpanded.values().next().value || null, {
        type: "group-click",
        groupId,
        editMode: false,
      });
      if (!nextGroupId) {
        applyExpandedMarkerGroupAction({ type: "group-click", groupId });
        return;
      }
      const focusMode = els.mapView?.classList.contains("is-focus-mode");
      const focusMaskHandoffStartPoint = markerGroupFocusHandoffPoint(
        state.markerGroupFocusId,
        els.mapCanvas.getBoundingClientRect(),
        {
          focusMode,
          focusScreenPoint: currentFocusMaskScreenPoint() || (focusMode ? getFocusTargetScreenPoint() : null),
        },
      );
      if (shouldCloseFocusBeforeMarkerGroupExpansion({
        focusMode,
        editMode: state.editMode,
      })) {
        // Keep the current map camera. The collection focus animation will start
        // from this exact view, while the stale ordinary detail/blur state is removed.
        closeFocusMode({ reason: "group-expand" });
      }
      expandMarkerGroup(groupId, currentMembers, { focusMaskHandoffStartPoint });
    });
    marker.addListener("mouseover", () => refreshGroupHover(true));
    marker.addListener("mouseout", () => refreshGroupHover(false));
    marker.addListener("dragend", (event) => {
      state.suppressMarkerClickUntil = performance.now() + 500;
      const lat = event.latLng?.lat();
      const lng = event.latLng?.lng();
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      updateSiteMarkerGroupSettings(groupId, { position: { lat, lng } });
      persistSiteSettings();
    });
    state.markerGroupMarkers.set(groupId, marker);
  }

  function sharedLocationLevels(items = []) {
    const levels = items.map((item) => Array.isArray(item.locationLevels)
      ? item.locationLevels.map((level) => String(level || "").trim()).filter(Boolean)
      : [],
    );
    if (!levels.length) return [];
    const shared = [];
    for (let index = 0; index < Math.min(...levels.map((entry) => entry.length)); index += 1) {
      const candidate = levels[0][index];
      if (levels.some((entry) => entry[index].toLocaleLowerCase() !== candidate.toLocaleLowerCase())) break;
      shared.push(candidate);
    }
    return shared;
  }

  function flattenAutoGroupEntities(group) {
    if (!group?.members) return [];
    return group.members.flatMap((item) => item.autoCluster ? flattenAutoGroupEntities(item) : [item]);
  }

  function autoMarkerClusterMaxZoom() {
    const value = Number(getSiteSettings()?.autoMarkerClusterMaxZoom);
    return Number.isFinite(value)
      ? Math.min(18, Math.max(3, value))
      : DEFAULT_AUTO_MARKER_CLUSTER_MAX_ZOOM;
  }

  function refreshAutoMarkerClustersAfterZoom() {
    if (!state.googleReady || !state.map) return;
    const zoom = Number(state.map.getZoom());
    if (state.lastAutoClusterZoom === zoom) return;
    state.lastAutoClusterZoom = zoom;
    renderMapMarkers(filteredUmbrellas());
  }

  function renderAutoMarkerGroupMarker(group, { hover = false } = {}) {
    if (!group?.members?.length) return;
    const representativeEntity = flattenAutoGroupEntities(group).find((item) => !item.manualCollection)
      || flattenAutoGroupEntities(group)[0];
    const representative = representativeEntity?.recordItems?.[0] || representativeEntity || group.members[0];
    const countText = group.recordCount > 99 ? "99+" : String(Math.max(0, group.recordCount));
    const visual = {
      category: "own",
      stateKey: "normal",
      hover,
      flagColor: "",
      partColors: activeMarkerSettings().autoClusterStyle,
      countText,
    };
    const icon = markerIcon(visual);
    const position = markerGroupCenter(group.members);
    const existing = state.autoMarkerGroupMarkers.get(group.id);
    if (existing) {
      existing.setPosition(position);
      existing.setIcon(icon);
      existing.setLabel(null);
      existing.setTitle(group.regionLabel || "Unknown area");
      existing.autoClusterData = group;
      return;
    }
    const marker = new google.maps.Marker({
      map: state.map,
      position,
      title: group.regionLabel || "Unknown area",
      icon,
      zIndex: markerZIndex(representative) + 1,
      optimized: false,
    });
    marker.autoClusterData = group;
    marker.addListener("click", (event) => {
      event.domEvent?.stopPropagation?.();
      closeMobileMapMenus();
      closeMapSearchPopover();
      if (els.mapView?.classList.contains("is-focus-mode")) closeFocusMode();
      collapseExpandedMarkerGroups();
      getMapLegendHint()?.onContextChange();
      const currentGroup = marker.autoClusterData;
      const mapRect = els.mapCanvas.getBoundingClientRect();
      const screenPoints = flattenAutoGroupEntities(currentGroup)
        .flatMap((member) => member.manualCollection && Array.isArray(member.recordItems)
          ? member.recordItems
          : [member],
        )
        .filter(hasCoordinates)
        .map((item) => getLatLngScreenPoint(new google.maps.LatLng(
          Number(item.coordinates.lat),
          Number(item.coordinates.lng),
        )));
      const focusTarget = autoMarkerGroupFocusTarget(currentGroup, state.map.getZoom(), {
        screenPoints,
        viewportWidth: mapRect.width,
        viewportHeight: mapRect.height,
      });
      if (!focusTarget) return;
      animateMarkerToFocus({ coordinates: focusTarget.coordinates }, {
        targetScreenPoint: getMapCenterScreenPoint(),
        targetZoom: focusTarget.targetZoom,
        revealFocusUI: false,
      });
    });
    marker.addListener("mouseover", () => {
      if (!state.autoMarkerGroupMarkers.has(group.id)) return;
      renderAutoMarkerGroupMarker(marker.autoClusterData, { hover: true });
    });
    marker.addListener("mouseout", () => {
      if (!state.autoMarkerGroupMarkers.has(group.id)) return;
      renderAutoMarkerGroupMarker(marker.autoClusterData);
    });
    state.autoMarkerGroupMarkers.set(group.id, marker);
    animateMarkerPopIn(marker, 0);
  }

  function cancelMarkerGroupBurstAnimation() {
    if (state.markerGroupBurstFrame) {
      cancelAnimationFrame(state.markerGroupBurstFrame);
      state.markerGroupBurstFrame = 0;
    }
    state.markerGroupCollapsing = false;
  }

  function fadeOutAndRemoveMarker(marker, duration = 180) {
    if (!marker) return;
    marker.setClickable(false);
    const startTime = performance.now();
    const startOpacity = typeof marker.getOpacity === "function" && Number.isFinite(marker.getOpacity())
      ? marker.getOpacity()
      : 1;
    const step = (now) => {
      if (!marker.getMap()) return;
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      marker.setOpacity(Math.max(0, startOpacity * (1 - eased)));
      if (t < 1) {
        requestAnimationFrame(step);
      } else {
        marker.setMap(null);
      }
    };
    requestAnimationFrame(step);
  }

  function animateMarkerPopIn(marker, delayMs = 0) {
    if (!marker) return;
    const duration = 180;
    const startAt = performance.now() + delayMs;
    marker.setOpacity(0);
    const step = (now) => {
      if (!marker.getMap()) return;
      if (now < startAt) {
        requestAnimationFrame(step);
        return;
      }
      const t = Math.min(1, (now - startAt) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      marker.setOpacity(eased);
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function animateMarkerGroupBurst(groupId, center, members) {
    cancelMarkerGroupBurstAnimation();
    const entries = (members || [])
      .filter(hasCoordinates)
      .map((item) => ({
        marker: state.markers.get(item.id),
        to: item.coordinates,
      }))
      .filter((entry) => entry.marker);
    if (!entries.length || !center) return;

    const duration = 280;
    const startTime = performance.now();
    entries.forEach(({ marker }) => {
      marker.setPosition(center);
      marker.setOpacity(0.15);
    });

    const step = (now) => {
      if (!state.markerGroupExpanded.has(groupId)) {
        state.markerGroupBurstFrame = 0;
        return;
      }
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      entries.forEach(({ marker, to }) => {
        if (!marker.getMap()) return;
        marker.setPosition({
          lat: center.lat + (to.lat - center.lat) * eased,
          lng: center.lng + (to.lng - center.lng) * eased,
        });
        marker.setOpacity(0.15 + 0.85 * eased);
      });
      if (t < 1) {
        state.markerGroupBurstFrame = requestAnimationFrame(step);
      } else {
        state.markerGroupBurstFrame = 0;
        entries.forEach(({ marker, to }) => {
          if (!marker.getMap()) return;
          marker.setPosition(to);
          marker.setOpacity(1);
        });
      }
    };
    state.markerGroupBurstFrame = requestAnimationFrame(step);
  }

  function collapseOffscreenExpandedMarkerGroup() {
    const expandedGroupId = state.markerGroupExpanded.values().next().value || null;
    if (!expandedGroupId || state.markerGroupCameraAnimating || state.isFocusCameraAnimating || state.markerGroupCollapsing) {
      return;
    }
    if (els.mapView?.classList.contains("is-focus-mode")) return;
    const boundsObj = state.map?.getBounds?.();
    if (!boundsObj) return;
    const ne = boundsObj.getNorthEast();
    const sw = boundsObj.getSouthWest();
    const bounds = { north: ne.lat(), south: sw.lat(), east: ne.lng(), west: sw.lng() };
    const members = state.umbrellas.filter((item) => (item.markerGroupId || "").trim() === expandedGroupId);
    if (areExpandedMarkerGroupMembersOutOfView(members, bounds)) {
      collapseExpandedMarkerGroups({ animate: false });
    }
  }

  function expandMarkerGroup(groupId, members, { focusMaskHandoffStartPoint = null } = {}) {
    if (!members || members.length < 2) return;
    const center = markerGroupPositionFor(members, siteMarkerGroupSettingsFor(groupId));
    if (!center) return;
    cancelMarkerGroupBurstAnimation();
    const settings = adaptMarkerGroupSettingsForViewport(siteMarkerGroupSettingsFor(groupId));
    state.markerGroupExpandedZoom = Number(settings.focusZoom) || Number(state.map?.getZoom()) || null;
    applyExpandedMarkerGroupAction({ type: "group-click", groupId }, { render: false });
    renderMapMarkers(filteredUmbrellas());
    animateMarkerGroupBurst(groupId, center, members);
    const groupTargetPoint = getMarkerGroupTargetScreenPoint();
    startMarkerGroupFocus(groupId, center, settings, { preview: false, pending: true, focusMaskHandoffStartPoint });
    animateMarkerToFocus({ coordinates: center }, {
      targetScreenPoint: groupTargetPoint,
      focusMaskStartPoint: focusMaskHandoffStartPoint,
      focusMaskTargetPoint: groupTargetPoint,
      targetZoom: settings.focusZoom,
      revealFocusUI: false,
      onComplete: () => {
        state.markerGroupCameraAnimating = false;
        revealApproxLabel();
      },
    });
  }

  function adaptMarkerGroupSettingsForViewport(settings) {
    if (!settings || !isMobileViewport()) return settings;
    const maxRadius = Math.max(60, Math.floor(window.innerWidth / 2 - 24));
    const baseRadius = Number(settings.radius) || 0;
    if (baseRadius <= maxRadius) return settings;
    const scale = maxRadius / baseRadius;
    return {
      ...settings,
      radius: Math.round(baseRadius * scale),
      feather: Math.round((Number(settings.feather) || 0) * scale),
      focusZoom: Number(((Number(settings.focusZoom) || 18) + Math.log2(scale)).toFixed(2)),
      labelDistance: Math.round((Number(settings.labelDistance) || 0) * scale),
    };
  }

  function getMarkerGroupTargetScreenPoint() {
    return {
      x: Math.round(window.innerWidth * 0.5),
      y: Math.round(window.innerHeight * 0.5),
    };
  }

  function startMarkerGroupFocus(groupId, center, settings, { preview = false, pending = false, focusMaskHandoffStartPoint = null } = {}) {
    state.markerGroupFocusId = groupId;
    state.markerGroupFocusPreview = preview;
    state.markerGroupFocusCenter = center;
    els.mapView?.classList.add("is-marker-group-focus");
    els.mapView?.classList.remove("is-blur-approx");
    const target = getMarkerGroupTargetScreenPoint();
    if (els.focusApproxLabel && !preview) {
      els.focusApproxLabel.style.left = `${target.x}px`;
      els.focusApproxLabel.style.top = `${target.y}px`;
      els.focusApproxLabel.style.setProperty("--group-label-offset", `${settings.radius + settings.feather}px`);
    }
    const initial = focusMaskHandoffStartPoint || target;
    setFocusMaskCenter(initial);
    els.focusBlur?.style.setProperty("--fb-blur", `${settings.blur}px`);
    els.focusBlur?.style.setProperty("--fb-radius", `${settings.radius}px`);
    els.focusBlur?.style.setProperty("--fb-feather", `${settings.feather}px`);
    els.focusBlur?.style.setProperty("--fb-veil", String(settings.veil));
    els.focusBlur?.style.setProperty("--fb-tint", "rgba(255, 255, 255, 0.5)");
    const legacyName = state.umbrellas.find((item) => item.markerGroupId === groupId)?.markerGroupName || "";
    renderFocusApproxLabel(siteMarkerGroupName(groupId, legacyName, settings, "en"), { preview, pending });
    getMapLegendHint()?.onContextChange();
    getLocalEditor()?.renderMarkerGroupSettingsControl();
  }

  function stopMarkerGroupFocus() {
    if (!state.markerGroupFocusId && !state.markerGroupFocusPreview) return;
    if (state.markerGroupFocusPreview && (state.cameraAnimationFrame || state.isFocusCameraAnimating)) {
      cancelFocusCameraAnimation();
    }
    state.markerGroupFocusId = null;
    state.markerGroupFocusPreview = false;
    state.markerGroupFocusCenter = null;
    els.mapView?.classList.remove("is-marker-group-focus");
    els.focusApproxLabel?.style.removeProperty("--group-label-offset");
    renderFocusApproxLabel("");
    ["--fb-blur", "--fb-radius", "--fb-feather", "--fb-veil", "--fb-tint"].forEach((name) => {
      els.focusBlur?.style.removeProperty(name);
    });
    getMapLegendHint()?.onContextChange();
    getLocalEditor()?.renderMarkerGroupSettingsControl();
  }

  function cancelFocusCameraAnimation() {
    stopEntryZoom?.();
    if (state.cameraAnimationFrame) {
      cancelAnimationFrame(state.cameraAnimationFrame);
      state.cameraAnimationFrame = null;
    }
    state.cameraAnimationId += 1;
    state.markerGroupCameraAnimating = false;
    state.isFocusCameraAnimating = false;
  }

  function defaultSiteMarkerGroupSettings() {
    const blur = state.blurSettings || defaultBlurSettings();
    return {
      focusZoom: 18,
      blur: blur.blurA,
      radius: blur.radiusA,
      feather: blur.featherA,
      veil: blur.veilA,
      labelDistance: blur.labelDistanceA,
      labelRotate: blur.labelRotateA,
      name: { ja: "", en: "" },
    };
  }

  function siteMarkerGroupSettingsFor(groupId) {
    const saved = getSiteSettings()?.markerGroups?.[groupId] || {};
    return markerGroupSettingsFor({ [groupId]: { ...defaultSiteMarkerGroupSettings(), ...saved } }, groupId);
  }

  function siteMarkerGroupName(groupId, legacyName = "", settings = null, language = state.lang) {
    const groups = { ...(getSiteSettings()?.markerGroups || {}) };
    if (settings) groups[groupId] = settings;
    return markerGroupNameFor(groups, groupId, legacyName, language);
  }

  function updateSiteMarkerGroupSettings(groupId, patch) {
    const siteSettings = ensureSiteSettings();
    const current = siteMarkerGroupSettingsFor(groupId);
    siteSettings.markerGroups = updateMarkerGroupSettings(
      { ...siteSettings.markerGroups, [groupId]: current },
      groupId,
      patch,
    );
    return siteMarkerGroupSettingsFor(groupId);
  }

  function applyExpandedMarkerGroupAction(action, { render = true } = {}) {
    const currentGroupId = state.markerGroupExpanded.values().next().value || null;
    const cameraAnimating = action.cameraAnimating ?? Boolean(state.markerGroupCameraAnimating || state.isFocusCameraAnimating);
    const focusedItem = els.mapView?.classList.contains("is-focus-mode")
      ? state.umbrellas.find((entry) => entry.id === state.focusMarkerId || entry.id === state.selectedId)
      : null;
    const preserveExpanded = action.preserveExpanded ?? Boolean(
      currentGroupId && focusedItem && markerGroupIdForSelection(focusedItem, state.umbrellas) === currentGroupId,
    );
    const nextGroupId = nextExpandedMarkerGroup(currentGroupId, {
      ...action,
      cameraAnimating,
      preserveExpanded,
    });
    const shouldStopPreview = shouldStopMarkerGroupPreview({
      previewActive: state.markerGroupFocusPreview,
      actionType: action.type,
      interactionType: action.interactionType,
      cameraAnimating,
    });
    if (nextGroupId === currentGroupId && !shouldStopPreview) return false;
    state.markerGroupExpanded.clear();
    if (nextGroupId) {
      state.markerGroupExpanded.add(nextGroupId);
    } else {
      state.markerGroupExpandedZoom = null;
    }
    if (state.markerGroupFocusId && state.markerGroupFocusId !== nextGroupId) stopMarkerGroupFocus();
    if (!nextGroupId && shouldStopPreview) stopMarkerGroupFocus();
    if (render) renderMapMarkers(filteredUmbrellas());
    return true;
  }

  function revealMarkerGroupForSelection(item) {
    if (state.editMode) return false;
    const currentGroupId = state.markerGroupExpanded.values().next().value || null;
    const nextGroupId = nextExpandedMarkerGroup(currentGroupId, {
      type: "programmatic-selection",
      groupId: markerGroupIdForSelection(item, state.umbrellas),
    });
    if (nextGroupId === currentGroupId) return false;

    state.markerGroupExpanded.clear();
    if (nextGroupId) {
      state.markerGroupExpanded.add(nextGroupId);
      state.markerGroupExpandedZoom = Number(state.map?.getZoom()) || Number(siteMarkerGroupSettingsFor(nextGroupId)?.focusZoom) || null;
    } else {
      state.markerGroupExpandedZoom = null;
    }
    renderMapMarkers(filteredUmbrellas());
    return true;
  }

  function collapseExpandedMarkerGroups({ animate = true } = {}) {
    if (state.markerGroupCollapsing) return;
    if (shouldCancelMarkerGroupCameraAnimation({
      markerGroupCameraAnimating: state.markerGroupCameraAnimating,
      markerGroupPreviewAnimating: state.markerGroupFocusPreview && Boolean(state.cameraAnimationFrame || state.isFocusCameraAnimating),
    })) {
      cancelFocusCameraAnimation();
    }
    const expandedGroupId = state.markerGroupExpanded.values().next().value || null;
    if (!expandedGroupId) {
      applyExpandedMarkerGroupAction({ type: "map-interaction", interactionType: "click" });
      return;
    }
    // 正在聚焦查看该集合内的某把伞时，点击空白地图应保持集合展开，不把清晰圆中的标点收起。
    const focusedItem = els.mapView?.classList.contains("is-focus-mode")
      ? state.umbrellas.find((entry) => entry.id === state.focusMarkerId || entry.id === state.selectedId)
      : null;
    if (focusedItem && markerGroupIdForSelection(focusedItem, state.umbrellas) === expandedGroupId) {
      return;
    }
    if (!animate) {
      cancelMarkerGroupBurstAnimation();
      applyExpandedMarkerGroupAction({ type: "map-interaction", interactionType: "click" });
      return;
    }
    const members = state.umbrellas.filter((item) => (item.markerGroupId || "").trim() === expandedGroupId && hasCoordinates(item));
    const center = markerGroupPositionFor(members, siteMarkerGroupSettingsFor(expandedGroupId));
    const entries = members
      .map((item) => {
        const marker = state.markers.get(item.id);
        const pos = marker?.getPosition?.();
        if (!marker || !pos) return null;
        return { marker, from: { lat: pos.lat(), lng: pos.lng() } };
      })
      .filter(Boolean);
    if (!center || !entries.length) {
      cancelMarkerGroupBurstAnimation();
      applyExpandedMarkerGroupAction({ type: "map-interaction", interactionType: "click" });
      return;
    }
    cancelMarkerGroupBurstAnimation();
    state.markerGroupCollapsing = true;
    if (state.markerGroupFocusId === expandedGroupId) stopMarkerGroupFocus();
    const duration = 220;
    const startTime = performance.now();
    const step = (now) => {
      if (!state.markerGroupCollapsing || !state.markerGroupExpanded.has(expandedGroupId)) {
        state.markerGroupBurstFrame = 0;
        state.markerGroupCollapsing = false;
        return;
      }
      const t = Math.min(1, (now - startTime) / duration);
      const eased = t * t * t;
      entries.forEach(({ marker, from }) => {
        if (!marker.getMap()) return;
        marker.setPosition({
          lat: from.lat + (center.lat - from.lat) * eased,
          lng: from.lng + (center.lng - from.lng) * eased,
        });
        marker.setOpacity(1 - 0.85 * eased);
      });
      if (t < 1) {
        state.markerGroupBurstFrame = requestAnimationFrame(step);
      } else {
        state.markerGroupBurstFrame = 0;
        state.markerGroupCollapsing = false;
        applyExpandedMarkerGroupAction({ type: "map-interaction", interactionType: "click" });
      }
    };
    state.markerGroupBurstFrame = requestAnimationFrame(step);
  }

  return {
    renderMapMarkers,
    autoMarkerClusterMaxZoom,
    refreshAutoMarkerClustersAfterZoom,
    collapseOffscreenExpandedMarkerGroup,
    getMarkerGroupTargetScreenPoint,
    startMarkerGroupFocus,
    stopMarkerGroupFocus,
    cancelFocusCameraAnimation,
    defaultSiteMarkerGroupSettings,
    siteMarkerGroupSettingsFor,
    siteMarkerGroupName,
    updateSiteMarkerGroupSettings,
    applyExpandedMarkerGroupAction,
    revealMarkerGroupForSelection,
    collapseExpandedMarkerGroups,
  };
}
