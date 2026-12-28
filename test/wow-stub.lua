-- Just enough of WoW for the addon to run. emit() hands each screenshot to the test.
STATUS, GONE = {}, {}
LISTED, HIDE, BROKEN, N, SHOTS = false, false, false, 0, 0
local now, timers, ticker, frames, SECRET = 100, {}, nil, {}, {}
local methods = {
    CreateTexture = function(s, _, layer) local t = NewObject(); t.layer = layer; s.kids[#s.kids + 1] = t; return t end,
    CreateFontString = function() return NewObject() end,
    Show = function(s) s.shown = true end,
    Hide = function(s)
        local wasShown = s.shown
        s.shown = false
        if wasShown and s.scripts.OnHide then s.scripts.OnHide(s) end
    end,
    SetShown = function(s, shown) if shown then s:Show() else s:Hide() end end,
    SetPoint = function(s, point, target, relativePoint, x, y)
        s.point, s.target, s.relativePoint, s.x, s.y = point, target, relativePoint, x, y
    end,
    GetPoint = function(s) return s.point, s.target, s.relativePoint, s.x, s.y end,
    SetSize = function(s, w, h) s.w, s.h = w, h end,
    SetScript = function(s, script, fn) s.scripts[script] = fn end,
    EnableMouse = function(s, enabled) s.mouseEnabled = enabled end,
    SetChecked = function(s, checked) s.checked = checked end,
    GetChecked = function(s) return s.checked end,
    StartMoving = function(s) s.moving = true end,
    StopMovingOrSizing = function(s) s.moving = false end,
    SetValue = function(s, value)
        s.value = value
        if s.scripts.OnValueChanged then s.scripts.OnValueChanged(s, value) end
    end,
}
function NewObject()
    return setmetatable({ shown = true, kids = {}, scripts = {} }, { __index = function(_, k)
        if k == "TitleText" then return NewObject() end
        return methods[k] or (k:match("^%u") and function() end) or nil
    end })
end
UIParent = NewObject()
function CreateFrame(_, name)
    local f = NewObject()
    frames[#frames + 1] = f
    if name then _G[name] = f end
    return f
end
function fire(event, arg)
    for _, f in ipairs(frames) do
        if f.scripts.OnEvent then f.scripts.OnEvent(f, event, arg) end
    end
end
Settings = {
    RegisterCanvasLayoutCategory = function(_, name) return { GetID = function() return name end } end,
    RegisterAddOnCategory = function() end,
    OpenToCategory = function(id) OPEN_SETTINGS = id end,
}
function GetPhysicalScreenSize() return 2560, 1440 end
function GetTime() return now end
function GetNormalizedRealmName() return "Stormrage" end
function GetCurrentRegion() return 1 end
function GetSpecializationInfoByID() return 64, "Frost" end
TEAM, RAID, UNKNOWNOBJECT = 1, false, "Unknown"
function GetNumGroupMembers() return TEAM end
function IsInRaid() return RAID end
function UnitName(u) if u == "player" then return "Me" end if u == "party4" then return "Unknown" end return "Mate" .. u:sub(-1), "Area52" end
function UnitClass() return "Druid", "DRUID" end
function UnitGroupRolesAssigned(u) return u == "party1" and "HEALER" or "NONE" end
C_PlayerInfo = { GetPlayerMythicPlusRatingSummary = function() return { currentSeasonScore = 3100 } end }
function issecretvalue(v) return v == SECRET end
C_Timer = { After = function(d, fn) timers[#timers + 1] = { now + d, fn } end, NewTicker = function(_, fn) ticker = fn end }
RaiderIO = { GetProfile = function(name, realm)
    if name == "Samerealm" then error("no realm") end
    return name == "Plâyer1" and realm == "Area52" and { mythicKeystoneProfile = { hasRenderableData = true, mplusMainCurrent = { score = 3900 }, mplusMainPrevious = { score = 3700 } } } or nil
end }
C_SpecializationInfo = { GetSpecialization = function() return 4 end, GetSpecializationInfo = function() return 105, "Restoration", "", 0, "HEALER" end }
SlashCmdList = {}
local clicked = {}
LFGListFrame = { ApplicationViewer = { RefreshButton = { HookScript = function(_, _, fn) clicked[#clicked + 1] = fn end } } }
function clickRefresh() for _, fn in ipairs(clicked) do fn() end end
C_LFGList = {
    HasActiveEntryInfo = function() return LISTED end,
    GetActiveEntryInfo = function() return LISTED and { activityIDs = { 9 } } or nil end,
    GetActivityInfoTable = function() return { fullName = "Murder Row (Mythic Keystone)", difficultyID = 8 } end,
    GetApplicantDungeonScoreForListing = function(i, m, activity) if m == 1 and activity == 9 and i < 3 then return { bestRunLevel = 14 + i, bestLevelIncrement = 0, finishedSuccess = i > 1 } end end,
    GetKeystoneForActivity = function() return 17 end,
    GetApplicants = function() local t = {} for i = 1, N do if not GONE[i] then t[#t + 1] = i end end return t end,
    GetApplicantInfo = function(i) return not GONE[i] and { applicationStatus = STATUS[i] or "applied", numMembers = 1 } end,
    GetApplicantMemberInfo = function(i)
        local name = HIDE and i == 1 and SECRET or i == 2 and "Samerealm" or "Plâyer" .. i .. "-Area52"
        return name, "MAGE", "Mage", 90, 331.4, 0, false, false, true, "DAMAGER", i == 2 and "guild" or nil, 2000 + i, 0, 0, 1, 64, i == 3
    end,
}
function Screenshot()
    SHOTS = SHOTS + 1
    if BROKEN then return end
    local c, runs = frames[1], {}
    assert(c.shown, "canvas hidden while the screenshot is taken")
    for _, t in ipairs(c.kids) do
        if t.layer == "ARTWORK" and t.shown then runs[#runs + 1] = ("[%d,%d,%d,%d]"):format(t.x, -t.y, t.w, t.h) end
    end
    emit(('{"w":%d,"h":%d,"runs":[%s]}'):format(c.w, c.h, table.concat(runs, ",")))
    fire("SCREENSHOT_SUCCEEDED")
end
function wait(seconds)
    for i = 1, math.floor(seconds * 10) do
        now = now + 0.1
        for j = #timers, 1, -1 do
            if timers[j][1] <= now then table.remove(timers, j)[2]() end
        end
        if i % 5 == 0 then ticker() end
    end
end
