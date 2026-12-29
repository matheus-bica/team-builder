-- Writes the applicant list to WoW's own log (Logs/General.log), where the Team Builder app reads it.
-- Without that, or after /tb pictures: draws it as black/white cells in the top-left corner, takes a
-- screenshot, hides it. The app decodes the picture and deletes it.
-- Message: rows of COLS cells, bits high to low: "GLA1", length (2 bytes), adler32 (4 bytes), text.
-- In the log it is hexadecimal. Keep in step with src/message.js and src/gamelog.js.

local COLS, CELL = 128, 4 -- cells per row, screen pixels per cell
local MAX_PLAYERS = 40    -- shortcut: longer lists are cut (the app says so), split into pages if it happens
local MAX_GONE = 10       -- shortcut: only the latest people who left
local MIN_GAP, REPEAT, HEARTBEAT = 5, 4, 60 -- seconds: between pictures, after a failed one, when nothing changes
local LOG_GAP, LINE = 2, 900 -- seconds between messages in the log, characters per line
local FILLER = 72 -- lines. WoW keeps its log in memory until there is about 32 KB of it (measured on a Mac), so this pushes the list out

local function say(text) print("|cff66ccffTeam Builder:|r " .. text) end
local function secret(v) return issecretvalue and issecretvalue(v) end

local function frameBytes(text)
    local a, b = 1, 0
    for i = 1, #text do
        a = (a + text:byte(i)) % 65521
        b = (b + a) % 65521
    end
    local function u16(n) return string.char(math.floor(n / 256), n % 256) end
    return "GLA1" .. u16(#text) .. u16(b) .. u16(a) .. text
end

-- Calls draw(row, firstCol, width) for each run of white cells; returns the row count.
local function eachRun(bytes, draw)
    local total, start = #bytes * 8, nil
    for i = 0, total do
        local col = i % COLS
        local on = i < total and math.floor(bytes:byte(math.floor(i / 8) + 1) / 2 ^ (7 - i % 8)) % 2 == 1
        if start and (not on or col == 0) then
            draw(math.floor(start / COLS), start % COLS, i - start)
            start = nil
        end
        if on and not start then start = i end
    end
    return math.ceil(total / COLS)
end

local canvas = CreateFrame("Frame", nil, UIParent)
canvas:SetIgnoreParentScale(true)
canvas:SetIgnoreParentAlpha(true)
canvas:SetFrameStrata("TOOLTIP")
canvas:SetFrameLevel(9000)
canvas:Hide()
local back = canvas:CreateTexture(nil, "BACKGROUND")
back:SetAllPoints()
back:SetColorTexture(0, 0, 0, 1)
local pool = {}

local function paint(text)
    local _, height = GetPhysicalScreenSize()
    canvas:SetScale(768 / height) -- one unit = one screen pixel
    canvas:ClearAllPoints()
    canvas:SetPoint("TOPLEFT", UIParent, "TOPLEFT", 0, 0)
    local used = 0
    local rows = eachRun(frameBytes(text), function(row, col, width)
        used = used + 1
        local t = pool[used]
        if not t then
            t = canvas:CreateTexture(nil, "ARTWORK")
            t:SetColorTexture(1, 1, 1, 1)
            pool[used] = t
        end
        t:ClearAllPoints()
        t:SetPoint("TOPLEFT", canvas, "TOPLEFT", col * CELL, -row * CELL)
        t:SetSize(width * CELL, CELL)
        t:Show()
    end)
    for i = used + 1, #pool do pool[i]:Hide() end
    canvas:SetSize(COLS * CELL, rows * CELL)
end

local memory = {} -- applicant id -> { status, members, at }, so people who left can still be shown with the reason

local function active(status) return status == "applied" or status == "invited" end

-- Level of an applicant's best key in the dungeon you listed, and 1 when it was in time. The game knows it before Raider.IO does.
-- bestLevelIncrement is no help: it was 0 for keys that were in time.
local function bestHere(id, member)
    local entry = C_LFGList.GetActiveEntryInfo()
    local activity = entry and entry.activityIDs and entry.activityIDs[1]
    local best = activity and C_LFGList.GetApplicantDungeonScoreForListing(id, member, activity)
    if not best or secret(best.bestRunLevel) or secret(best.finishedSuccess) then return 0, 0 end
    return best.bestRunLevel or 0, best.finishedSuccess and 1 or 0
end

-- Returns the application as remembered, and how many of its members WoW refused to reveal.
local function remember(id)
    local info = C_LFGList.GetApplicantInfo(id)
    if not info then return nil, 0 end
    if secret(info.applicationStatus) or secret(info.numMembers) then return nil, 1 end
    local entry, members, hidden = memory[id] or {}, {}, 0
    local myRealm = GetNormalizedRealmName() or ""
    for m = 1, info.numMembers do
        local name, class, _, _, ilvl, _, _, _, _, role, relation, score, _, _, _, specID, leaver = C_LFGList.GetApplicantMemberInfo(id, m)
        if secret(name) or secret(class) or secret(ilvl) or secret(role) or secret(score) or not name then
            hidden = hidden + 1
        else
            if not name:find("-", 1, true) then name = name .. "-" .. myRealm end
            local spec = specID and not secret(specID) and select(2, GetSpecializationInfoByID(specID))
            local level, timed = bestHere(id, m)
            members[#members + 1] = { id = id, name = name, class = class or "", role = role or "",
                ilvl = math.floor(ilvl or 0), score = score or 0, spec = spec or "", status = info.applicationStatus,
                leaver = not secret(leaver) and leaver and 1 or 0, level = level, timed = timed,
                relation = not secret(relation) and relation or "" }
        end
    end
    if entry.status ~= info.applicationStatus then entry.status, entry.at = info.applicationStatus, GetTime() end
    if #members > 0 or not entry.members then entry.members = members end
    memory[id] = entry
    return { status = entry.status, members = members }, hidden
end

-- Returns applicants, how many there are, how many WoW refused to reveal, and the latest ones who are gone.
local function collect()
    local players, total, hidden, present, taken = {}, 0, 0, {}, {}
    for _, id in ipairs(C_LFGList.GetApplicants() or {}) do
        present[id] = true
        local entry, unseen = remember(id)
        if not entry or active(entry.status) then
            total, hidden = total + unseen + (entry and #entry.members or 0), hidden + unseen
            for _, p in ipairs(entry and entry.members or {}) do
                taken[p.name] = true
                if #players < MAX_PLAYERS then players[#players + 1] = p end
            end
        end
    end
    local gone, left = {}, {}
    for id, entry in pairs(memory) do
        if active(entry.status) and not present[id] then entry.status, entry.at = "gone", GetTime() end
        if not active(entry.status) and entry.status ~= "inviteaccepted" then gone[#gone + 1] = entry end
    end
    table.sort(gone, function(a, b) return a.at > b.at end)
    for _, entry in ipairs(gone) do
        for _, p in ipairs(entry.members) do
            if not taken[p.name] and #left < MAX_GONE and #players + #left < MAX_PLAYERS then -- someone who applied again is no longer gone
                taken[p.name], p.status = true, entry.status
                left[#left + 1] = p
            end
        end
    end
    return players, total, hidden, left
end

-- The party you are building, yourself included. Raids are too big to list.
local function collectTeam()
    local team, size = {}, GetNumGroupMembers()
    if IsInRaid() or size < 2 then return team, 0 end
    for i = 0, size - 1 do
        local unit = i == 0 and "player" or "party" .. i
        local name, realm = UnitName(unit)
        local _, class = UnitClass(unit)
        local role = UnitGroupRolesAssigned(unit)
        if name and not secret(name) and not secret(realm) and name ~= UNKNOWNOBJECT then
            if not realm or realm == "" then realm = GetNormalizedRealmName() or "" end
            local rating = C_PlayerInfo.GetPlayerMythicPlusRatingSummary(unit)
            local score = rating and rating.currentSeasonScore
            team[#team + 1] = { id = "T", name = name .. "-" .. realm, class = not secret(class) and class or "",
                role = not secret(role) and role ~= "NONE" and role or "", ilvl = 0,
                score = not secret(score) and score or 0, spec = "" }
        end
    end
    return team, size
end

-- Name and difficulty of the dungeon or raid you listed, and the level of your own key for it (0 when it is not your key).
local function listedActivity()
    local entry = C_LFGList.GetActiveEntryInfo()
    local activity = entry and entry.activityIDs and entry.activityIDs[1]
    local info = activity and C_LFGList.GetActivityInfoTable(activity)
    local name = info and info.fullName
    local level = activity and C_LFGList.GetKeystoneForActivity(activity)
    return name and not secret(name) and name or "", info and info.difficultyID or 0, not secret(level) and level or 0
end

-- Score of the player's main character, this season and last, from the Raider.IO addon when it is installed. 0 when unknown.
local function mainScores(fullName)
    if not RaiderIO then return 0, 0 end
    local name, realm = fullName:match("^([^-]+)-(.+)$")
    local ok, profile = pcall(function() return RaiderIO.GetProfile(name, realm).mythicKeystoneProfile end)
    if not ok or not profile or not profile.hasRenderableData then return 0, 0 end
    local now, before = profile.mplusMainCurrent, profile.mplusMainPrevious
    return now and now.score or 0, before and before.score or 0
end

-- Your own character, for the "My parses" window: Name-Realm, class, role, spec.
local function ownCharacter()
    local index = C_SpecializationInfo.GetSpecialization()
    local _, spec, role
    if index then _, spec, _, _, role = C_SpecializationInfo.GetSpecializationInfo(index) end
    return UnitName("player") .. "-" .. (GetNormalizedRealmName() or ""), select(2, UnitClass("player")), role or "", spec or ""
end

local seq, lastShot, repeatAt, lastBody = 0, -100, nil, nil -- lastBody: what the app already has
local ready, shooting, wanted, wasListed, greeted = false, false, false, false, false

local DEFAULT_ICON_SIZE, MIN_ICON_SIZE, MAX_ICON_SIZE = 41, 16, 96
local preview, dragging, settingsCategory
local status = CreateFrame("Frame", "TeamBuilderStatus", UIParent)
status:SetMovable(true)
status:SetClampedToScreen(true)
status:EnableMouse(false)
status:RegisterForDrag("LeftButton")
local statusIcon = status:CreateTexture(nil, "ARTWORK")
statusIcon:SetAllPoints()
statusIcon:SetTexture("Interface\\AddOns\\TeamBuilder\\icon")
status:Hide()

local function stopDragging()
    if not dragging then return end
    dragging = false
    status:StopMovingOrSizing()
    status:SetUserPlaced(false)
    local point, _, relativePoint, x, y = status:GetPoint()
    TeamBuilderDB.iconPosition = { point = point, relativePoint = relativePoint, x = x, y = y }
end
status:SetScript("OnDragStart", function()
    status:StartMoving()
    dragging = true
end)
status:SetScript("OnDragStop", stopDragging)
status:SetScript("OnHide", stopDragging)

local function refreshStatus()
    local listed = ready and not TeamBuilderDB.off and C_LFGList.HasActiveEntryInfo()
    status:SetShown(ready and (preview or listed) and true or false)
    return listed
end

local function setupStatusSettings()
    local saved = TeamBuilderDB
    local pos = saved.iconPosition or { point = "TOP", relativePoint = "TOP", x = 0, y = -70 }
    status:SetPoint(pos.point, UIParent, pos.relativePoint, pos.x, pos.y)
    local size = saved.iconSize or DEFAULT_ICON_SIZE
    status:SetSize(size, size)
    local unlocked = saved.iconUnlocked ~= false
    status:EnableMouse(unlocked)

    local panel = CreateFrame("Frame")
    local title = panel:CreateFontString(nil, "ARTWORK", "GameFontNormalLarge")
    title:SetPoint("TOPLEFT", panel, "TOPLEFT", 16, -16)
    title:SetText("Team Builder")

    local unlock = CreateFrame("CheckButton", "TeamBuilderUnlockIcon", panel, "UICheckButtonTemplate")
    unlock:SetPoint("TOPLEFT", title, "BOTTOMLEFT", -4, -14)
    unlock:SetChecked(unlocked)
    local unlockLabel = unlock:CreateFontString(nil, "ARTWORK", "GameFontHighlight")
    unlockLabel:SetPoint("LEFT", unlock, "RIGHT", 4, 0)
    unlockLabel:SetText("Unlock icon position (drag with the left mouse button)")
    unlock:SetScript("OnClick", function(self)
        stopDragging()
        saved.iconUnlocked = not not self:GetChecked()
        status:EnableMouse(saved.iconUnlocked)
    end)

    local slider = CreateFrame("Slider", "TeamBuilderIconSize", panel)
    slider:SetPoint("TOPLEFT", title, "BOTTOMLEFT", 0, -76)
    slider:SetSize(220, 18)
    slider:SetOrientation("HORIZONTAL")
    slider:SetMinMaxValues(MIN_ICON_SIZE, MAX_ICON_SIZE)
    slider:SetValueStep(1)
    slider:SetObeyStepOnDrag(true)
    slider:EnableMouse(true)
    local track = slider:CreateTexture(nil, "BACKGROUND")
    track:SetPoint("LEFT", slider, "LEFT", 0, 0)
    track:SetPoint("RIGHT", slider, "RIGHT", 0, 0)
    track:SetHeight(4)
    track:SetColorTexture(0.45, 0.45, 0.45, 1)
    slider:SetThumbTexture("Interface\\Buttons\\UI-SliderBar-Button-Horizontal")
    local sizeLabel = panel:CreateFontString(nil, "ARTWORK", "GameFontHighlight")
    sizeLabel:SetPoint("BOTTOMLEFT", slider, "TOPLEFT", 0, 5)
    sizeLabel:SetFormattedText("Icon size: %d", size)
    slider:SetValue(size)
    slider:SetScript("OnValueChanged", function(_, value)
        saved.iconSize = value
        status:SetSize(value, value)
        sizeLabel:SetFormattedText("Icon size: %d", value)
    end)

    local previewButton = CreateFrame("Button", "TeamBuilderIconPreview", panel, "UIPanelButtonTemplate")
    previewButton:SetPoint("TOPLEFT", slider, "BOTTOMLEFT", 0, -16)
    previewButton:SetSize(120, 24)
    previewButton:SetText("Show preview")
    previewButton:SetScript("OnClick", function(self)
        preview = not preview
        self:SetText(preview and "Hide preview" or "Show preview")
        refreshStatus()
    end)

    settingsCategory = Settings.RegisterCanvasLayoutCategory(panel, "Team Builder")
    Settings.RegisterAddOnCategory(settingsCategory)
end

local function usesLog() return C_Log and C_Log.LogMessage and not TeamBuilderDB.pictures end

local function writeLog(text)
    local hex = frameBytes(text):gsub(".", function(c) return ("%02x"):format(c:byte()) end)
    local parts = math.ceil(#hex / LINE)
    for i = 1, parts do
        C_Log.LogMessage(("TeamBuilder %d.%d/%d %s"):format(seq, i, parts, hex:sub((i - 1) * LINE + 1, i * LINE)))
    end
    local filler = ("-"):rep(LINE)
    for _ = 1, FILLER do C_Log.LogMessage(filler) end
end

local function shoot(kind, players, total, hidden, left)
    local activity, difficulty, level = listedActivity()
    local team, size = {}, 0
    if kind ~= "TEST" then team, size = collectTeam() end
    local lines = { table.concat({ kind, total, hidden, GetCurrentRegion() or 0, activity, difficulty, size, level, ownCharacter() }, "\t") }
    for _, list in ipairs({ players, left or {}, team }) do
        for _, p in ipairs(list) do
            local main, mainBefore = mainScores(p.name)
            lines[#lines + 1] = table.concat({ p.id, p.name, p.class, p.role, p.ilvl, p.score, p.spec, p.status or "applied", p.leaver or 0, main, mainBefore, p.level or 0, p.timed or 0, p.relation or "" }, "\t")
        end
    end
    local body = table.concat(lines, "\n")
    if body == lastBody then return end -- WoW often reports a change when there is none
    seq = seq + 1
    lastBody, lastShot, greeted = body, GetTime(), true
    local text = body:gsub("\t", "\t" .. seq .. "\t", 1)
    if usesLog() then return writeLog(text) end
    shooting = true
    paint(text)
    canvas:Show()
    local mine = seq
    C_Timer.After(0.1, function() Screenshot() end) -- give the game a frame to draw it
    C_Timer.After(1.5, function()
        if shooting and seq == mine then
            shooting = false
            canvas:Hide()
            repeatAt, lastBody = GetTime() + REPEAT, nil
        end
    end)
end

local function tick()
    local now = GetTime()
    local listed = refreshStatus()
    if not ready or shooting or TeamBuilderDB.off or now - lastShot < (usesLog() and LOG_GAP or MIN_GAP) then return end
    if listed then
        if not wasListed then memory = {} end
        local due = now - lastShot >= HEARTBEAT -- also when nothing changed, so the app knows the list is still right
        if not wasListed or due then lastBody = nil end
        if wanted or not wasListed or due or (repeatAt and now >= repeatAt) then
            repeatAt = nil
            shoot("LISTED", collect())
        end
    elseif wasListed then
        shoot("CLOSED", {}, 0, 0)
    elseif not greeted then
        shoot("ME", {}, 0, 0) -- once after login, so the app knows who you are
    end
    wasListed, wanted = listed, false
end
C_Timer.NewTicker(0.5, tick)

-- Backup when screenshots do not work: a window to copy the names from.
local box
local function showCopyBox(players)
    if not box then
        box = CreateFrame("Frame", "TeamBuilderCopyBox", UIParent, "BasicFrameTemplateWithInset")
        box:SetSize(340, 260)
        box:SetPoint("CENTER")
        box:SetFrameStrata("DIALOG")
        box.edit = CreateFrame("EditBox", nil, box)
        box.edit:SetMultiLine(true)
        box.edit:SetFontObject(ChatFontNormal)
        box.edit:SetPoint("TOPLEFT", 14, -34)
        box.edit:SetWidth(310)
        box.edit:SetScript("OnEscapePressed", function() box:Hide() end)
        if box.TitleText then box.TitleText:SetText("Copy, then paste into Team Builder") end
    end
    local names = {}
    for i, p in ipairs(players) do names[i] = p.name end
    box:Show()
    box.edit:SetText(table.concat(names, "\n"))
    box.edit:HighlightText()
    box.edit:SetFocus()
end

-- Sends the list now, also when nothing changed.
local function resend() wanted, lastBody, lastShot = true, nil, GetTime() - MIN_GAP end

-- WoW's own refresh button above the applicants does it too.
local hooked = false
local function hookRefresh()
    local viewer = LFGListFrame and LFGListFrame.ApplicationViewer
    if hooked or not (viewer and viewer.RefreshButton) then return end
    hooked = true
    viewer.RefreshButton:HookScript("OnClick", resend)
end

local events = CreateFrame("Frame")
for _, e in ipairs({ "ADDON_LOADED", "PLAYER_ENTERING_WORLD", "LFG_LIST_APPLICANT_LIST_UPDATED",
    "LFG_LIST_APPLICANT_UPDATED", "LFG_LIST_ACTIVE_ENTRY_UPDATE", "GROUP_ROSTER_UPDATE", "SCREENSHOT_SUCCEEDED", "SCREENSHOT_FAILED" }) do
    events:RegisterEvent(e)
end
events:SetScript("OnEvent", function(_, event, arg)
    if event == "ADDON_LOADED" then
        if arg == "TeamBuilder" then
            TeamBuilderDB = TeamBuilderDB or {}
            setupStatusSettings()
        end
        hookRefresh() -- WoW may load that window later than this addon
    elseif event == "PLAYER_ENTERING_WORLD" then
        ready = false
        status:Hide()
        hookRefresh()
        C_Timer.After(3, function() ready, wanted, lastBody = true, true, nil end) -- screenshots taken while loading get lost
    elseif event == "SCREENSHOT_SUCCEEDED" or event == "SCREENSHOT_FAILED" then
        if shooting then
            shooting = false
            canvas:Hide()
            if event == "SCREENSHOT_FAILED" then repeatAt, lastBody = GetTime() + REPEAT, nil end
        end
    else
        if event == "LFG_LIST_APPLICANT_UPDATED" and arg then remember(arg) end -- the reason is only certain to be there right now
        wanted = true
    end
end)

SLASH_TEAMBUILDER1, SLASH_TEAMBUILDER2 = "/tb", "/teambuilder"
SlashCmdList.TEAMBUILDER = function(arg)
    if arg == "test" then
        if shooting then return say("busy, try again in a second.") end
        wanted = true -- the real list comes back right after it
        shoot("TEST", {
            { id = 1, name = "Testone-Stormrage", class = "WARRIOR", role = "TANK", ilvl = 330, score = 2840, spec = "Protection" },
            { id = 2, name = "Tësttwö-Area52", class = "PRIEST", role = "HEALER", ilvl = 325, score = 2510, spec = "Holy" },
            { id = 2, name = "Тестри-Гордунни", class = "MAGE", role = "DAMAGER", ilvl = 320, score = 1900, spec = "Frost", leaver = 1 },
        }, 3, 0)
        say("sent 3 made-up names to the app.")
    elseif arg == "refresh" then
        if TeamBuilderDB.off then return say("off. Type /tb on first.") end
        if not C_LFGList.HasActiveEntryInfo() then return say("your group is not listed.") end
        resend()
        say("sending the list to the app again.")
    elseif arg == "pictures" then
        TeamBuilderDB.pictures = not TeamBuilderDB.pictures or nil
        resend()
        say(TeamBuilderDB.pictures and "sending with screenshots. Type /tb pictures again to go back." or "sending without screenshots.")
    elseif arg == "off" or arg == "on" then
        TeamBuilderDB.off = arg == "off" or nil
        refreshStatus()
        wasListed = false
        say(arg == "off" and "off. Nothing is sent until /tb on." or "on.")
    elseif arg == "settings" then
        Settings.OpenToCategory(settingsCategory:GetID())
    else
        local players, total, hidden = collect()
        say(("%s, %d applied, %d readable, %d hidden by WoW. Listed for: %s. Also: /tb settings, /tb refresh, /tb test, /tb pictures, /tb on, /tb off"):format(
            TeamBuilderDB.off and "OFF" or C_LFGList.HasActiveEntryInfo() and "listed" or "not listed",
            total, #players, hidden, (listedActivity()) ~= "" and (listedActivity()) or "unknown"))
        if #players > 0 then showCopyBox(players) end
    end
end
