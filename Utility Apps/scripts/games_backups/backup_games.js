'use strict'
const fs = require('fs')
const path = require('path')
const os = require('os')
const crypto = require('crypto')
const util = require('util')
const readline = require('readline')
const { exec, spawnSync } = require('child_process')

// ============================================
// CONFIG
// ============================================
const CONFIG = {
    GITHUB_BASE_PATH: `D:/Bibliotecas/Others/GitHub/choukpop-games-saves`,
    MODS_BASE_PATH: `D:/Bibliotecas/Others/Jogos`,
    OPTISCALER_FOLDER: `D:/Bibliotecas/Others/Jogos/Random/Optiscaler`,
    SKIP_GAME_FOLDER_CHECK: false,
    TEST_ROOT_PATH: `C:/Users/ChouKpop/Desktop/backup_test`
}

const MENU_TEXTS = {
    saves: { menuLabel: 'Saves', subtitle: 'Saves' },
    mods: { menuLabel: 'Mods / Configs', subtitle: 'Mods / Configs' },
    special: {
        testEnvironment: 'Test Environment',
        deleteTestFolder: folderName => `Delete Test Folder (${folderName})`
    }
}

const appState = { isTestEnvironment: false }

// ============================================
// CONSTANTES
// ============================================
const HASH_CHUNK_SIZE = 4 * 1024 * 1024
const MTIME_TOLERANCE_MS = 2000
const DETAILS_LIMIT = 15
const DETAIL_INDENT = ' '.repeat(10)
const OTHER_SAVES_FOLDER = 'Other Saves'
const TAR_COMMAND = process.platform === 'win32'
    ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe')
    : 'bsdtar'
const KEYS_UP = ['\x1b[A', '\x1bOA']
const KEYS_DOWN = ['\x1b[B', '\x1bOB']
const KEYS_FIRST = ['\x1b[H', '\x1bOH', '\x1b[1~']
const KEYS_LAST = ['\x1b[F', '\x1bOF', '\x1b[4~']
const KEYS_ENTER = ['\r', '\n']
const KEYS_BACK = ['\x1b', '\x7f', '\b']
const KEY_PATTERN = /\x1b\[[0-9;]*[A-Za-z~]|\x1bO[A-Za-z]|[\s\S]/g
const SCREEN_ROWS_RESERVED = 14
const HIDE_CURSOR = '\x1b[?25l'
const SHOW_CURSOR = '\x1b[?25h'
const CATEGORY_KEYS = ['mods', 'configs']
const SUBFOLDER_SHORTCUTS = { mods: 'MODDED/MODS', configs: 'MODDED/CONFIGS' }

// ============================================
// CORES
// ============================================
const colorize = (hex, text) => process.stdout.isTTY ? util.styleText(hex, text) : text
const boldColorText = text => colorize('#ffffff', text)
const greenText = text => colorize('#4caf50', text)
const redText = text => colorize('#f44336', text)
const dimText = text => colorize('#888888', text)
const cyanText = text => colorize('#00bcd4', text)
const yellowText = text => colorize('#ffeb3b', text)
const purpleText = text => colorize('#9c27b0', text)

// ============================================
// SCREEN
// ============================================
const screen = (() => {
    let hasContent = false
    const isBlank = line => util.stripVTControlCharacters(line).trim() === ''
    const toLines = parts => {
        const lines = parts.flat(Infinity)
            .filter(part => part !== null && part !== undefined && part !== false)
            .flatMap(part => String(part).split('\n'))
        while (lines.length && isBlank(lines[0])) lines.shift()
        while (lines.length && isBlank(lines[lines.length - 1])) lines.pop()
        return lines
    }
    const draw = (parts, { attached = false, lineEnd = '\n' } = {}) => {
        const lines = toLines(parts)
        if (lines.length === 0) return
        const gap = hasContent && !attached ? '\n' : ''
        process.stdout.write(gap + lines.join('\n') + lineEnd)
        hasContent = true
    }
    const clearProgress = () => {
        if (!process.stdout.isTTY) return
        readline.clearLine(process.stdout, 0)
        readline.cursorTo(process.stdout, 0)
    }
    return {
        clear() { console.clear(); hasContent = false },
        block: (...parts) => draw(parts),
        add: (...parts) => draw(parts, { attached: true }),
        prompt: (parts, attached = false) => draw(parts, { attached, lineEnd: ' ' }),
        answer: text => process.stdout.write(text + '\n'),
        progress(text) { clearProgress(); process.stdout.write(text) },
        clearProgress,
        end: () => process.stdout.write('\n')
    }
})()

// ============================================
// HELPERS DE CAMINHO
// ============================================
function getTestFolder(folderName) {
    return path.join(CONFIG.TEST_ROOT_PATH, folderName)
}

function getMirrorPath(sourceSaveBase, targetPath) {
    const windowsPath = path.win32.resolve(sourceSaveBase, targetPath)
    const driveMatch = windowsPath.match(/^([A-Za-z]):[\\/]*(.*)$/)
    if (!driveMatch) {
        const otherParts = windowsPath.replace(/:/g, '_').split(/[\\/]+/).filter(Boolean)
        return path.join(getTestFolder('game_mirror'), 'other', ...otherParts)
    }
    const driveFolder = `${driveMatch[1].toUpperCase()}_drive`
    const pathParts = driveMatch[2].split(/[\\/]+/).filter(Boolean)
    return path.join(getTestFolder('game_mirror'), driveFolder, ...pathParts)
}

function getBaseDest(isModItem, isInstall = false) {
    if (appState.isTestEnvironment && !isInstall) return getTestFolder(isModItem ? 'mods_configs' : 'saves')
    return isModItem ? CONFIG.MODS_BASE_PATH : CONFIG.GITHUB_BASE_PATH
}

const resolveSaveBase = saveBase => saveBase.replace('%USERPROFILE%', process.env.USERPROFILE)
const toDisplayPath = somePath => path.normalize(somePath).replace(/\//g, '\\')
const resolveSubFolder = subFolder => SUBFOLDER_SHORTCUTS[String(subFolder).trim().toLowerCase()] || subFolder
const normalizeIgnorePath = ignorePath => ignorePath.replace(/\\/g, '/').replace(/^\.\/|\/+$/g, '').toLowerCase()

// ============================================
// PARSING DO DATABASE
// ============================================
function parseJsonWithComments(text) {
    const outputChars = []
    let insideString = false
    let index = 0
    if (text.charCodeAt(0) === 0xFEFF) index++
    while (index < text.length) {
        const currentChar = text[index]
        const nextChar = text[index + 1]
        if (insideString) {
            outputChars.push(currentChar)
            if (currentChar === '\\' && nextChar !== undefined) {
                outputChars.push(nextChar); index += 2; continue
            }
            if (currentChar === '"') insideString = false
            index++; continue
        }
        if (currentChar === '"') { insideString = true; outputChars.push(currentChar); index++; continue }
        if (currentChar === '/' && nextChar === '/') {
            while (index < text.length && text[index] !== '\n' && text[index] !== '\r') { outputChars.push(' '); index++ }
            continue
        }
        if (currentChar === '/' && nextChar === '*') {
            const endIndex = text.indexOf('*/', index + 2)
            const commentEnd = endIndex === -1 ? text.length : endIndex + 2
            while (index < commentEnd) {
                const isLineBreak = text[index] === '\n' || text[index] === '\r'
                outputChars.push(isLineBreak ? text[index] : ' ')
                index++
            }
            continue
        }
        if (currentChar === '}' || currentChar === ']') {
            let lookBackIndex = outputChars.length - 1
            while (lookBackIndex >= 0 && /\s/.test(outputChars[lookBackIndex])) lookBackIndex--
            if (lookBackIndex >= 0 && outputChars[lookBackIndex] === ',') outputChars[lookBackIndex] = ' '
        }
        outputChars.push(currentChar); index++
    }
    return JSON.parse(outputChars.join(''))
}

function failDatabase(message) {
    screen.block(redText(`[DATABASE ERROR] ${message}`))
    screen.end()
    process.exit(1)
}

function normalizeStringList(value, fieldName, gameLabel) {
    if (value === undefined) return []
    if (!Array.isArray(value) || !value.every(entry => typeof entry === 'string' && entry.trim() !== '')) {
        failDatabase(`${gameLabel}: "${fieldName}" must be a list of names in quotes.`)
    }
    return value.map(entry => entry.trim())
}

function normalizeIgnoreList(value, fieldName, gameLabel) {
    if (value === undefined) return []
    if (!Array.isArray(value) || !value.every(entry => typeof entry === 'string' && entry.trim() !== '' && !path.isAbsolute(entry) && !entry.split(/[\\/]/).includes('..'))) {
        failDatabase(`${gameLabel}: "${fieldName}" must be a list of relative paths (no ".." and no full paths).`)
    }
    return value.map(normalizeIgnorePath)
}

function normalizeItem(item, sourceSaveBase, gameLabel, prefix) {
    if (typeof item.targetPath !== 'string' || item.targetPath === '') {
        failDatabase(`${gameLabel}, ${prefix}: needs a "targetPath".`)
    }
    return {
        ...item,
        sourceSaveBase,
        ignore: normalizeIgnoreList(item.ignore, `${prefix}.ignore`, gameLabel)
    }
}

function normalizeGroup(gameLabel, group, game) {
    if (!group || typeof group.name !== 'string' || group.name.trim() === '') {
        failDatabase(`${gameLabel}: each group needs a "name".`)
    }
    const rawItems = Array.isArray(group.items) ? group.items : []
    const directItems = []
    const groupRequires = normalizeStringList(group.requires, `group "${group.name}".requires`, gameLabel)
    const groupConflicts = normalizeStringList(group.conflictsWith, `group "${group.name}".conflictsWith`, gameLabel)

    const resolveItemBase = (entry, fallbackLabel) => {
        const base = entry.saveBase || group.saveBase || game._fallbackSaveBase
        if (typeof base !== 'string' || base === '') {
            failDatabase(`${gameLabel}, group "${group.name}", ${fallbackLabel}: needs a "saveBase" on the group or on the game's first source.`)
        }
        return resolveSaveBase(base)
    }

    rawItems.forEach((entry, entryIndex) => {
        const base = resolveItemBase(entry, `item #${entryIndex + 1}`)
        const normalized = normalizeItem(entry, base, gameLabel, `group "${group.name}", item #${entryIndex + 1}`)
        directItems.push({ ...normalized, groupName: group.name })
    })

    return {
        name: group.name,
        saveBase: group.saveBase ? resolveSaveBase(group.saveBase) : undefined,
        items: directItems,
        requires: groupRequires,
        conflictsWith: groupConflicts
    }
}

function normalizeGame(game) {
    const gameLabel = `Game "${game.name}"`
    if (game.saveBase !== undefined || game.items !== undefined) {
        failDatabase(`${gameLabel} still uses the old format ("saveBase"/"items" at game level). Move them into "sources": [ { "saveBase": "...", "items": [ ... ] } ].`)
    }
    if (!Array.isArray(game.sources) || game.sources.length === 0) {
        failDatabase(`${gameLabel} needs a "sources" list with at least one source.`)
    }
    const sources = []
    const items = []
    const fallbackSaveBase = game.sources[0] && typeof game.sources[0].saveBase === 'string'
        ? resolveSaveBase(game.sources[0].saveBase)
        : undefined
    game._fallbackSaveBase = fallbackSaveBase

    game.sources.forEach((source, sourceIndex) => {
        const sourceLabel = `${gameLabel}, source #${sourceIndex + 1}`
        if (typeof source.saveBase !== 'string' || source.saveBase === '') failDatabase(`${sourceLabel} needs a "saveBase".`)
        if (!Array.isArray(source.items) || source.items.length === 0) failDatabase(`${sourceLabel} needs an "items" list with at least one item.`)
        if (source.backupFolder !== undefined) {
            const backupFolder = source.backupFolder
            if (typeof backupFolder !== 'string' || backupFolder.trim() === '' || path.isAbsolute(backupFolder) || backupFolder.split(/[\\/]/).includes('..')) {
                failDatabase(`${sourceLabel}: "backupFolder" must be a folder name in quotes, like "Game" (no ".." and no full paths).`)
            }
        }
        const sourceSaveBase = resolveSaveBase(source.saveBase)
        sources.push({ ...source, saveBase: sourceSaveBase })

        source.items.forEach((item, itemIndex) => {
            if (item.saveBase !== undefined) {
                failDatabase(`${sourceLabel}, item #${itemIndex + 1}: "saveBase" inside an item is no longer supported. Create another source with that "saveBase" instead.`)
            }
            if (item.restartKeep !== undefined) {
                const isValidList = Array.isArray(item.restartKeep) && item.restartKeep.every(entry =>
                    typeof entry === 'string' && entry.trim() !== '' && !path.isAbsolute(entry) && !entry.split(/[\\/]/).includes('..'))
                if (!isValidList || String(item.type).toLowerCase() !== 'folder') {
                    failDatabase(`${sourceLabel}, item #${itemIndex + 1}: "restartKeep" must be a list of relative paths, on a "folder" item.`)
                }
            }
            const otherSaves = item.otherSavesFolder
            if (otherSaves !== undefined && (typeof otherSaves !== 'string' || otherSaves.trim() === '' || path.isAbsolute(otherSaves) || otherSaves.split(/[\\/]/).includes('..'))) {
                failDatabase(`${sourceLabel}, item #${itemIndex + 1}: "otherSavesFolder" must be a folder path inside the game folder, like "Other Saves" (no ".." and no full paths).`)
            }
            const normalized = normalizeItem(item, sourceSaveBase, gameLabel, `source #${sourceIndex + 1}, item #${itemIndex + 1}`)
            items.push({
                ...normalized,
                sourceIndex,
                backupFolder: source.backupFolder,
                groupName: item.group || null
            })
        })
    })

    let groups = []
    if (game.groups !== undefined) {
        if (!Array.isArray(game.groups)) failDatabase(`${gameLabel}: "groups" must be a list.`)
        groups = game.groups.map(group => normalizeGroup(gameLabel, group, game))
        const groupNames = new Set(groups.map(group => group.name))
        for (const group of groups) {
            for (const req of group.requires) {
                if (!groupNames.has(req)) failDatabase(`${gameLabel}, group "${group.name}": "requires" unknown group "${req}".`)
            }
            for (const conflict of group.conflictsWith) {
                if (!groupNames.has(conflict)) failDatabase(`${gameLabel}, group "${group.name}": "conflictsWith" unknown group "${conflict}".`)
            }
        }
    }

    const categories = [].concat(game.categories || []).map(category => String(category).toLowerCase())
    const unknownCategory = categories.find(category => !CATEGORY_KEYS.includes(category))
    if (unknownCategory !== undefined) {
        failDatabase(`${gameLabel}: unknown category "${unknownCategory}". Use "mods" and/or "configs".`)
    }
    if (game.lastWorkingPatch !== undefined && (typeof game.lastWorkingPatch !== 'string' || game.lastWorkingPatch.trim() === '')) {
        failDatabase(`${gameLabel}: "lastWorkingPatch" must be a text with quotes, like "1.7.3".`)
    }
    if (game.optiScalerPath !== undefined && (typeof game.optiScalerPath !== 'string' || game.optiScalerPath.trim() === '')) {
        failDatabase(`${gameLabel}: "optiScalerPath" must be the game .exe folder, in quotes.`)
    }

    return { ...game, categories, sources, items, groups }
}

// ============================================
// DATABASE
// ============================================
const dbPath = path.join(__dirname, 'database.json')
const parsedDb = parseJsonWithComments(fs.readFileSync(dbPath, 'utf8'))
const database = (() => {
    const gamesList = (parsedDb.games || []).map(game => normalizeGame({ ...game, _category: 'games' }))
    const modsList = (parsedDb.mods_configs || []).map(game => normalizeGame({ ...game, _category: 'mods_configs' }))
    return [...gamesList, ...modsList]
})()

// ============================================
// HELPERS DE ITENS/GRUPOS
// ============================================
function getAllGameItems(game) {
    return [...game.items, ...game.groups.flatMap(group => group.items)]
}

function getItemGroupLabel(game, item) {
    return item.groupName || null
}

function getItemPaths(game, item, isInstall = false) {
    const sourcePath = path.resolve(item.sourceSaveBase, item.targetPath)
    const itemName = path.basename(sourcePath)
    const displayName = item.displayName || itemName
    const isModItem = item.isMod !== undefined ? item.isMod : game.isMod
    const baseDest = getBaseDest(isModItem, isInstall)
    const gameFolder = game.folderName || game.name || ''
    let repoBase = path.normalize(path.join(baseDest, gameFolder))
    if (item.subFolder) repoBase = path.normalize(path.join(repoBase, resolveSubFolder(item.subFolder)))
    if (item.backupFolder) repoBase = path.normalize(path.join(repoBase, item.backupFolder))
    const destPath = path.normalize(path.join(repoBase, item.targetPath))
    return { sourcePath, destPath, itemName, displayName, repoBase, isModItem }
}

function getInstallPaths(game, item) {
    const { sourcePath, destPath, displayName } = getItemPaths(game, item, true)
    const gamePath = appState.isTestEnvironment ? getMirrorPath(item.sourceSaveBase, item.targetPath) : sourcePath
    return { storedPath: destPath, gamePath, displayName }
}

function checkIfItemHasContent(itemPath, itemType) {
    if (!fs.existsSync(itemPath)) return false
    if (itemType === 'file') return true
    try {
        const files = fs.readdirSync(itemPath)
        if (files.length === 0) return false
        for (const file of files) {
            const fullPath = path.join(itemPath, file)
            const stat = fs.statSync(fullPath)
            if (stat.isFile()) return true
            if (stat.isDirectory() && checkIfItemHasContent(fullPath, 'folder')) return true
        }
        return false
    } catch (err) { return false }
}

function isGroupInstalled(game, group) {
    return group.items.some(item => {
        const { gamePath } = getInstallPaths(game, item)
        return checkIfItemHasContent(gamePath, item.type)
    })
}

function formatInstalledGroups(game) {
    if (!game.groups || game.groups.length === 0) return ''
    const parts = game.groups
        .filter(group => isGroupInstalled(game, group))
        .map(group => group.name)
    return dimText('Installed: ') + (parts.length > 0 ? greenText(parts.join(' + ')) : yellowText('none'))
}

function getConflictWarning(game) {
    const conflicts = []
    for (const group of game.groups) {
        if (!isGroupInstalled(game, group)) continue
        for (const conflictName of group.conflictsWith) {
            const targetGroup = game.groups.find(g => g.name === conflictName)
            if (!targetGroup) continue
            if (isGroupInstalled(game, targetGroup)) conflicts.push(`${group.name} + ${conflictName}`)
        }
    }
    if (conflicts.length === 0) return null
    return redText(`[WARNING] Conflicts detected (${conflicts.join(' | ')}). The game may crash!`)
}

// ============================================
// HELPERS DE UI / INPUT
// ============================================
function printTestBanner() {
    if (!appState.isTestEnvironment) return
    screen.block(
        yellowText('[TEST ENVIRONMENT] Official files are only read. Everything is written to:'),
        dimText(`    ${toDisplayPath(CONFIG.TEST_ROOT_PATH)}`)
    )
}

function printSectionTitle(title) {
    screen.block(
        dimText('// =========================================='),
        dimText('// ') + purpleText(title),
        dimText('// ==========================================')
    )
    printTestBanner()
}

function printMainTitle(subtitle) {
    screen.block(
        dimText('==========================================='),
        purpleText('              GAMES MANAGER'),
        dimText('===========================================')
    )
    printTestBanner()
    if (subtitle) screen.block(boldColorText(subtitle))
}

function readKeys(handler) {
    return new Promise(resolve => {
        const onData = receivedText => {
            for (const keyText of receivedText.match(KEY_PATTERN)) {
                if (keyText === '\x03') { screen.end(); process.exit(130) }
                const result = handler(keyText)
                if (result === undefined) continue
                process.stdin.removeListener('data', onData)
                process.stdin.setRawMode(false)
                process.stdin.pause()
                resolve(result)
                return
            }
        }
        process.stdin.setRawMode(true)
        process.stdin.setEncoding('utf8')
        process.stdin.resume()
        process.stdin.on('data', onData)
    })
}

function waitOrBack(questionText = '') {
    screen.prompt([dimText('Enter = continue | Esc = back'), questionText])
    return readKeys(keyText => {
        if (KEYS_BACK.includes(keyText)) {
            screen.answer(dimText('back'))
            return false
        }
        if (KEYS_ENTER.includes(keyText)) {
            screen.answer('')
            return true
        }
    })
}

async function askYesNoKey(questionText, defaultAnswer = 'y', attached = false) {
    const hint = defaultAnswer === 'y' ? '[Y/n]' : '[y/N]'
    const hintLine = attached ? null : dimText('y/n = answer | Enter = default | Esc = back')
    screen.prompt([hintLine, `${questionText} ${dimText(hint)}`], attached)
    const result = await readKeys(keyText => {
        if (KEYS_BACK.includes(keyText)) {
            screen.answer(dimText('back'))
            return null
        }
        const key = keyText.toLowerCase()
        if (!KEYS_ENTER.includes(keyText) && key !== 'y' && key !== 'n') return
        const answer = KEYS_ENTER.includes(keyText) ? defaultAnswer : key
        screen.answer(answer === 'y' ? greenText('y') : redText('n'))
        return answer === 'y'
    })
    return result
}

async function askChoiceWithArrows({ drawScreen, heading, options, renderOption, hintText }) {
    let selectedIndex = 0
    let firstVisibleIndex = 0
    const drawEverything = () => {
        const maxVisibleOptions = Math.max(5, (process.stdout.rows || 30) - SCREEN_ROWS_RESERVED)
        if (selectedIndex < firstVisibleIndex) firstVisibleIndex = selectedIndex
        if (selectedIndex >= firstVisibleIndex + maxVisibleOptions) firstVisibleIndex = selectedIndex - maxVisibleOptions + 1
        const endVisibleIndex = Math.min(options.length, firstVisibleIndex + maxVisibleOptions)
        drawScreen()
        screen.block(
            heading,
            firstVisibleIndex > 0 && dimText(`  ... ${firstVisibleIndex} more above`),
            options.slice(firstVisibleIndex, endVisibleIndex).map((option, offset) => renderOption(option, firstVisibleIndex + offset === selectedIndex)),
            endVisibleIndex < options.length && dimText(`  ... ${options.length - endVisibleIndex} more below`)
        )
        screen.block(hintText)
    }
    process.stdout.write(HIDE_CURSOR)
    drawEverything()
    const chosen = await readKeys(keyText => {
        if (KEYS_ENTER.includes(keyText)) return options[selectedIndex]
        if (KEYS_BACK.includes(keyText)) return null
        if (KEYS_UP.includes(keyText)) selectedIndex = (selectedIndex - 1 + options.length) % options.length
        else if (KEYS_DOWN.includes(keyText)) selectedIndex = (selectedIndex + 1) % options.length
        else if (KEYS_FIRST.includes(keyText)) selectedIndex = 0
        else if (KEYS_LAST.includes(keyText)) selectedIndex = options.length - 1
        else return
        drawEverything()
    })
    process.stdout.write(SHOW_CURSOR)
    return chosen
}

// ============================================
// HELPERS DE FICHEIROS
// ============================================
const makeDirectory = dirPath => fs.mkdirSync(dirPath, { recursive: true })
const alignFileDate = (destPath, sourceStat) => fs.utimesSync(destPath, sourceStat.atime, sourceStat.mtime)
const deletePath = targetPath => fs.rmSync(targetPath, { recursive: true, force: true })

function isIgnoredPath(relativeLower, ignoreSet) {
    if (!ignoreSet || ignoreSet.size === 0) return false
    for (const ignored of ignoreSet) {
        if (relativeLower === ignored || relativeLower.startsWith(`${ignored}/`)) return true
    }
    return false
}

function copyFileKeepingDate(sourcePath, destPath, sourceStat) {
    fs.copyFileSync(sourcePath, destPath)
    fs.utimesSync(destPath, sourceStat.atime, sourceStat.mtime)
}

function hashFile(filePath) {
    const hash = crypto.createHash('sha256')
    const chunkBuffer = Buffer.allocUnsafe(HASH_CHUNK_SIZE)
    const fileDescriptor = fs.openSync(filePath, 'r')
    try {
        let bytesRead
        while ((bytesRead = fs.readSync(fileDescriptor, chunkBuffer, 0, chunkBuffer.length, null)) > 0) {
            hash.update(chunkBuffer.subarray(0, bytesRead))
        }
    } finally { fs.closeSync(fileDescriptor) }
    return hash.digest('hex')
}

function compareFileWithBackup(sourcePath, destPath, sourceStat, onHashStart) {
    if (!fs.existsSync(destPath)) return { needsCopy: true, isNew: true, verifiedByHash: false }
    const destStat = fs.statSync(destPath)
    if (destStat.size !== sourceStat.size) return { needsCopy: true, isNew: false, verifiedByHash: false }
    if (Math.abs(destStat.mtimeMs - sourceStat.mtimeMs) <= MTIME_TOLERANCE_MS) return { needsCopy: false, isNew: false, verifiedByHash: false }
    if (onHashStart) onHashStart()
    const isSameContent = hashFile(sourcePath) === hashFile(destPath)
    return { needsCopy: !isSameContent, isNew: false, verifiedByHash: isSameContent }
}

function countFiles(dir, ignoreSet = null, relativeFolder = '') {
    let count = 0
    try {
        for (const file of fs.readdirSync(dir)) {
            const relPath = relativeFolder ? `${relativeFolder}/${file}` : file
            if (ignoreSet && isIgnoredPath(relPath.toLowerCase(), ignoreSet)) continue
            const fullPath = path.join(dir, file)
            count += fs.statSync(fullPath).isDirectory() ? countFiles(fullPath, ignoreSet, relPath) : 1
        }
    } catch (err) { }
    return count
}

function createProgressPrinter(totalFiles) {
    let lastPercent = -1
    return (processedFiles, force = false, note = '') => {
        if (totalFiles === 0) return
        const percent = Math.floor((processedFiles / totalFiles) * 100)
        if (percent === lastPercent && !force) return
        lastPercent = percent
        const shortNote = note ? ` - ${note.slice(0, 40)}` : ''
        screen.progress(dimText(`    Progress: [${processedFiles}/${totalFiles}] ${percent}%${shortNote}`))
    }
}

function syncWithProgress(source, dest, ignoreList = []) {
    const ignoreSet = new Set((ignoreList || []).map(normalizeIgnorePath))
    const totalFiles = fs.statSync(source).isDirectory() ? countFiles(source, ignoreSet) : 1
    const printProgress = createProgressPrinter(totalFiles)
    const report = { newFiles: 0, changedFiles: 0, unchangedFiles: 0, verifiedByHash: 0, onlyInBackup: 0 }
    let processedFiles = 0
    const syncRecursive = (sourcePath, destPath, relativeFolder = '') => {
        const sourceStat = fs.statSync(sourcePath)
        if (sourceStat.isDirectory()) {
            const sourceEntries = fs.readdirSync(sourcePath).filter(entryName => {
                const rel = relativeFolder ? `${relativeFolder}/${entryName}` : entryName
                return !isIgnoredPath(rel.toLowerCase(), ignoreSet)
            })
            makeDirectory(destPath)
            for (const entryName of sourceEntries) {
                const rel = relativeFolder ? `${relativeFolder}/${entryName}` : entryName
                syncRecursive(path.join(sourcePath, entryName), path.join(destPath, entryName), rel)
            }
            if (fs.existsSync(destPath)) {
                const sourceEntrySet = new Set(sourceEntries)
                for (const backupEntryName of fs.readdirSync(destPath)) {
                    if (sourceEntrySet.has(backupEntryName)) continue
                    const rel = relativeFolder ? `${relativeFolder}/${backupEntryName}` : backupEntryName
                    if (isIgnoredPath(rel.toLowerCase(), ignoreSet)) continue
                    report.onlyInBackup++
                }
            }
            return
        }
        const comparison = compareFileWithBackup(sourcePath, destPath, sourceStat, () => printProgress(processedFiles, true, `hashing ${path.basename(sourcePath)}`))
        if (comparison.needsCopy) {
            makeDirectory(path.dirname(destPath))
            copyFileKeepingDate(sourcePath, destPath, sourceStat)
            if (comparison.isNew) report.newFiles++
            else report.changedFiles++
        } else {
            report.unchangedFiles++
            if (comparison.verifiedByHash) { alignFileDate(destPath, sourceStat); report.verifiedByHash++ }
        }
        processedFiles++
        printProgress(processedFiles)
    }
    printProgress(0, true)
    syncRecursive(source, dest, '')
    screen.clearProgress()
    return report
}

function listRelativeFiles(rootFolder, relativeFolder = '') {
    return fs.readdirSync(path.join(rootFolder, relativeFolder), { withFileTypes: true }).flatMap(entry => {
        const relativePath = relativeFolder ? `${relativeFolder}/${entry.name}` : entry.name
        return entry.isDirectory() ? listRelativeFiles(rootFolder, relativePath) : [relativePath]
    })
}

function listCurrentSaveFiles(saveFolder, keepList) {
    const keptPaths = ['save_backups', ...keepList]
        .map(entry => entry.replace(/\\/g, '/').replace(/^\.\/|\/+$/g, '').toLowerCase())
    return listRelativeFiles(saveFolder).filter(relativePath => {
        const lowerPath = relativePath.toLowerCase()
        if (/^[^/]+\.(zip|7z)$/.test(lowerPath)) return false
        return !keptPaths.some(kept => lowerPath === kept || lowerPath.startsWith(`${kept}/`))
    })
}

function copyFiles(fromFolder, toFolder, relativePaths) {
    for (const relativePath of relativePaths) {
        const destPath = path.join(toFolder, relativePath)
        fs.mkdirSync(path.dirname(destPath), { recursive: true })
        fs.cpSync(path.join(fromFolder, relativePath), destPath, { preserveTimestamps: true })
    }
}

function withTempFolder(work) {
    const tempFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'save_backup_'))
    try { return work(tempFolder) } finally { fs.rmSync(tempFolder, { recursive: true, force: true }) }
}

function getOtherSavesFolder(game, item) {
    return path.resolve(getItemPaths(game, item).repoBase, item.otherSavesFolder || OTHER_SAVES_FOLDER)
}

function getZipSortKey(fileName) {
    const match = fileName.match(/(\d{2})_(\d{2})_(\d{4})_(\d{2})h(\d{2})/)
    if (!match) return ''
    const [, day, month, year, hour, minute] = match
    return `${year}${month}${day}${hour}${minute}`
}

function createSaveZip(saveFolder, relativePaths, backupsFolder, namePrefix) {
    const twoDigits = number => String(number).padStart(2, '0')
    const now = new Date()
    const date = `${twoDigits(now.getDate())}_${twoDigits(now.getMonth() + 1)}_${now.getFullYear()}`
    const time = `${twoDigits(now.getHours())}h${twoDigits(now.getMinutes())}`
    fs.mkdirSync(backupsFolder, { recursive: true })
    const baseName = `${namePrefix}_${date}_${time}`
    let zipPath = path.join(backupsFolder, `${baseName}.zip`)
    for (let copyNumber = 2; fs.existsSync(zipPath); copyNumber++) zipPath = path.join(backupsFolder, `${baseName}_${copyNumber}.zip`)
    return withTempFolder(tempFolder => {
        const stagingFolder = path.join(tempFolder, 'files')
        const checkFolder = path.join(tempFolder, 'check')
        const tempZip = path.join(tempFolder, 'save.zip')
        fs.mkdirSync(checkFolder)
        copyFiles(saveFolder, stagingFolder, relativePaths)
        runTar(['-a', '-c', '-f', tempZip, '-C', stagingFolder, '--', ...fs.readdirSync(stagingFolder)])
        runTar(['-x', '-f', tempZip, '-C', checkFolder])
        for (const relativePath of relativePaths) {
            const original = fs.readFileSync(path.join(saveFolder, relativePath))
            const extracted = path.join(checkFolder, relativePath)
            if (!fs.existsSync(extracted) || !fs.readFileSync(extracted).equals(original)) throw new Error(`Zip check failed: ${relativePath}`)
        }
        fs.copyFileSync(tempZip, zipPath)
        if (!fs.readFileSync(zipPath).equals(fs.readFileSync(tempZip))) throw new Error('Zip check failed after copy')
        return zipPath
    })
}

function deleteSaveFiles(saveFolder, relativePaths) {
    for (const relativePath of relativePaths) {
        fs.rmSync(path.join(saveFolder, relativePath), { force: true })
        let parentFolder = path.posix.dirname(relativePath)
        while (parentFolder !== '.') {
            const fullFolder = path.join(saveFolder, parentFolder)
            if (fs.existsSync(fullFolder)) {
                if (fs.readdirSync(fullFolder).length > 0) break
                fs.rmdirSync(fullFolder)
            }
            parentFolder = path.posix.dirname(parentFolder)
        }
    }
}

function getSaveFolder(item) {
    const officialFolder = path.resolve(item.sourceSaveBase, item.targetPath)
    if (!appState.isTestEnvironment) return officialFolder
    const mirrorFolder = path.resolve(getMirrorPath(item.sourceSaveBase, item.targetPath))
    if (!fs.existsSync(mirrorFolder) && fs.existsSync(officialFolder)) {
        fs.cpSync(officialFolder, mirrorFolder, { recursive: true, preserveTimestamps: true })
    }
    return mirrorFolder
}

function runTar(args) {
    const result = spawnSync(TAR_COMMAND, args, { windowsHide: true, encoding: 'utf8' })
    if (result.error) throw result.error
    if (result.status !== 0) throw new Error(`tar failed: ${result.stderr.trim()}`)
}

function getCommonFolder(folders) {
    let commonParts = folders[0].split(path.sep)
    for (const folder of folders.slice(1)) {
        const parts = folder.split(path.sep)
        let length = 0
        while (length < commonParts.length && commonParts[length] === parts[length]) length++
        commonParts = commonParts.slice(0, length)
    }
    return path.resolve(commonParts.join(path.sep) + path.sep)
}

function openInExplorer(folder) {
    if (!fs.existsSync(folder)) return redText(`[ERROR] Folder not found: ${toDisplayPath(folder)}`)
    exec(`explorer "${folder.replace(/\//g, '\\')}"`)
    return null
}

function openFolders(game) {
    const preferTest = (testPath, officialPath) =>
        appState.isTestEnvironment && fs.existsSync(testPath) ? testPath : officialPath
    const allItems = getAllGameItems(game)
    const gameErrors = game.sources.map(source => {
        const folders = allItems.filter(item => item.sourceSaveBase === source.saveBase).map(item => {
            const officialPath = path.resolve(item.sourceSaveBase, item.targetPath)
            const itemPath = preferTest(path.resolve(getMirrorPath(item.sourceSaveBase, item.targetPath)), officialPath)
            return item.type.toLowerCase() === 'folder' ? itemPath : path.dirname(itemPath)
        })
        return openInExplorer(getCommonFolder(folders))
    }).filter(Boolean)
    const getRepoFolder = isInstall => getCommonFolder(allItems.map(item => path.resolve(getItemPaths(game, item, isInstall).repoBase)))
    const backupError = openInExplorer(preferTest(getRepoFolder(false), getRepoFolder(true)))
    return [...gameErrors, backupError].filter(Boolean)
}

// ============================================
// ANÁLISE / DIFF
// ============================================
function createChange(sign, rootPath, filePath, stat) {
    const name = toDisplayPath(path.relative(rootPath, filePath) || path.basename(filePath))
    return { sign, name, size: stat.size, date: stat.mtime }
}

function shortenPath(filePath) {
    const maxLength = Math.max(20, (process.stdout.columns || 120) - DETAIL_INDENT.length - 36)
    return filePath.length > maxLength ? `…${filePath.slice(1 - maxLength)}` : filePath
}

function formatSize(bytes) {
    const units = ['b', 'kb', 'mb', 'gb']
    let size = bytes, unitIndex = 0
    while (size >= 1024 && unitIndex < units.length - 1) { size /= 1024; unitIndex++ }
    return `${unitIndex === 0 ? size : size.toFixed(1)}${units[unitIndex]}`
}

function formatDate(date) {
    const twoDigits = number => String(number).padStart(2, '0')
    return `${twoDigits(date.getDate())}/${twoDigits(date.getMonth() + 1)} ${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}`
}

function analyzeCopy(sourcePath, destPath, report, ignoreList = []) {
    const ignoreSet = new Set((ignoreList || []).map(normalizeIgnorePath))
    const analyzeRecursive = (srcPath, dstPath, relativeFolder) => {
        const sourceStat = fs.statSync(srcPath)
        if (sourceStat.isDirectory()) {
            const normalizeName = name => process.platform === 'win32' ? name.toLowerCase() : name
            const sourceEntries = fs.readdirSync(srcPath).filter(entryName => {
                const rel = relativeFolder ? `${relativeFolder}/${entryName}` : entryName
                return !isIgnoredPath(rel.toLowerCase(), ignoreSet)
            })
            for (const entryName of sourceEntries) {
                const rel = relativeFolder ? `${relativeFolder}/${entryName}` : entryName
                analyzeRecursive(path.join(srcPath, entryName), path.join(dstPath, entryName), rel)
            }
            if (fs.existsSync(dstPath)) {
                const sourceNames = new Set(sourceEntries.map(normalizeName))
                for (const entryName of fs.readdirSync(dstPath)) {
                    if (sourceNames.has(normalizeName(entryName))) continue
                    const rel = relativeFolder ? `${relativeFolder}/${entryName}` : entryName
                    if (isIgnoredPath(rel.toLowerCase(), ignoreSet)) continue
                    const extraPath = path.join(dstPath, entryName)
                    const extraStat = fs.statSync(extraPath)
                    const isFolder = extraStat.isDirectory()
                    const extraFiles = isFolder ? listRelativeFiles(extraPath).map(file => path.join(extraPath, file)) : [extraPath]
                    report.onlyInBackup += extraFiles.length
                    for (const filePath of extraFiles) report.changes.push(createChange('-', report.destRoot, filePath, fs.statSync(filePath)))
                    report.extraPaths.push(extraPath)
                }
            }
            return
        }
        const comparison = compareFileWithBackup(srcPath, dstPath, sourceStat)
        if (!comparison.needsCopy) {
            report.unchangedFiles++
            if (comparison.verifiedByHash && !report.readOnly) alignFileDate(dstPath, sourceStat)
        } else {
            if (comparison.isNew) report.newFiles++
            else report.changedFiles++
            report.changes.push(createChange(comparison.isNew ? '+' : '~', report.sourceRoot, srcPath, sourceStat))
        }
    }
    analyzeRecursive(sourcePath, destPath, '')
    return report
}

// ============================================
// RENDERIZAÇÃO DE ROWS
// ============================================
function getStatusColumn(rows, nameWidth, showDetails) {
    const itemEnd = 6 + nameWidth
    const detailEnds = showDetails
        ? rows.flatMap(row => (row.changes || []).slice(0, DETAILS_LIMIT)
            .map(change => DETAIL_INDENT.length + 2 + shortenPath(change.name).length))
        : []
    return Math.max(itemEnd, ...detailEnds) + 2
}

function formatDetails(row, statusColumn) {
    const lines = row.changes.slice(0, DETAILS_LIMIT).map(change => {
        const text = `${change.sign} ${shortenPath(change.name)}`.padEnd(statusColumn - DETAIL_INDENT.length)
        if (change.sign === '+') return DETAIL_INDENT + greenText(text) + dimText(`(new, ${formatSize(change.size)})`)
        if (change.sign === '~') return DETAIL_INDENT + yellowText(text) + dimText(`(changed, ${formatDate(change.date)})`)
        return DETAIL_INDENT + redText(text) + dimText(`(${change.note || 'only in backup'})`)
    })
    const hiddenCount = row.changes.length - DETAILS_LIMIT
    if (hiddenCount > 0) lines.push(DETAIL_INDENT + dimText(`... ${hiddenCount} more`))
    return lines
}

function buildRowLines(rows, cursorRow, nameWidth, showDetails) {
    const statusColumn = getStatusColumn(rows, nameWidth, showDetails)
    const lines = []
    let previousGroup = null
    let previousSection = null
    for (const row of rows) {
        const groupLine = cyanText(row.group)
        const addLine = (text, isHeader = false) => lines.push({ text, row, groupLine, isHeader })
        if (row.group !== previousGroup) {
            if (previousGroup !== null) addLine('', true)
            addLine(groupLine, true)
            previousGroup = row.group
        }
        if (row.section && row.section !== previousSection) {
            if (previousSection !== null) addLine('', true)
            previousSection = row.section
        }
        const isCursor = row === cursorRow
        const pointer = isCursor ? cyanText('>') : ' '
        const checkbox = !row.selectable ? '   ' : row.checked ? greenText('[✓]') : dimText('[ ]')
        const paddedName = row.name.padEnd(statusColumn - 6)
        const name = isCursor ? cyanText(paddedName) : row.selectable ? paddedName : dimText(paddedName)
        addLine(`${pointer} ${checkbox} ${name}${row.status}`)
        if (showDetails && row.changes) formatDetails(row, statusColumn).forEach(text => addLine(text))
    }
    return lines
}

const formatRows = (rows, nameWidth, showDetails = false) =>
    buildRowLines(rows, null, nameWidth, showDetails).map(line => line.text)

const getNameWidth = rows => Math.max(0, ...rows.map(row => row.name.length))

// ============================================
// SELEÇÃO
// ============================================
async function askSelection({ drawScreen, rows, getSummary, enterText, allowMirror = false, allowEmpty = false }) {
    const nameWidth = getNameWidth(rows)
    let selectedIndex = Math.max(0, rows.findIndex(row => row.selectable))
    let firstVisibleLine = 0
    let showDetails = false
    const getSelectedRows = () => rows.filter(row => row.selectable && row.checked)
    const drawEverything = () => {
        const maxVisible = Math.max(5, (process.stdout.rows || 30) - SCREEN_ROWS_RESERVED - 6)
        const lines = buildRowLines(rows, rows[selectedIndex], nameWidth, showDetails)
        const cursorStart = lines.findIndex(line => line.row === rows[selectedIndex] && !line.isHeader)
        const cursorEnd = lines.map(line => line.row).lastIndexOf(rows[selectedIndex])
        if (cursorEnd >= firstVisibleLine + maxVisible) firstVisibleLine = cursorEnd - maxVisible + 1
        if (cursorStart < firstVisibleLine) firstVisibleLine = cursorStart
        firstVisibleLine = Math.max(0, Math.min(firstVisibleLine, lines.length - maxVisible))
        if (selectedIndex === 0) firstVisibleLine = 0
        const visibleLines = lines.slice(firstVisibleLine, firstVisibleLine + maxVisible)
        const hiddenBelow = lines.length - firstVisibleLine - visibleLines.length
        const selectedRows = getSelectedRows()
        drawScreen()
        screen.block(yellowText('[SELECT ITEMS]'))
        screen.block(
            firstVisibleLine > 0 && dimText('  ... more above'),
            firstVisibleLine > 0 && !visibleLines[0].isHeader && visibleLines[0].groupLine,
            visibleLines.map(line => line.text),
            hiddenBelow > 0 && dimText('  ... more below')
        )
        screen.block(getSummary(selectedRows))
        screen.block(
            dimText(`Space = check/uncheck | A = all | N = none | D = ${showDetails ? 'hide' : 'show'} details`),
            dimText(`Enter = ${enterText}${allowMirror ? ' | M = mirror' : ''} | Esc = back`)
        )
    }
    process.stdout.write(HIDE_CURSOR)
    drawEverything()
    const chosen = await readKeys(keyText => {
        const key = keyText.toLowerCase()
        const isEnter = KEYS_ENTER.includes(keyText)
        const isMirror = allowMirror && key === 'm'
        if (KEYS_BACK.includes(keyText)) return null
        if (isEnter || isMirror) {
            const selectedRows = getSelectedRows()
            if (selectedRows.length === 0 && !allowEmpty) return
            return { selectedRows, mirror: isMirror }
        }
        if (key === 'd') showDetails = !showDetails
        else if (keyText === ' ') { const row = rows[selectedIndex]; if (row.selectable) row.checked = !row.checked }
        else if (key === 'a' || key === 'n') { for (const row of rows) row.checked = row.selectable && key === 'a' }
        else if (KEYS_UP.includes(keyText)) selectedIndex = (selectedIndex - 1 + rows.length) % rows.length
        else if (KEYS_DOWN.includes(keyText)) selectedIndex = (selectedIndex + 1) % rows.length
        else if (KEYS_FIRST.includes(keyText)) selectedIndex = 0
        else if (KEYS_LAST.includes(keyText)) selectedIndex = rows.length - 1
        else return
        drawEverything()
    })
    process.stdout.write(SHOW_CURSOR)
    return chosen
}

const sumRows = (rows, key) => rows.reduce((total, row) => total + (row.report ? row.report[key] : 0), 0)

// ============================================
// MENU PRINCIPAL
// ============================================
function getMainMenuOptions() {
    const options = [
        { mode: 'saves', label: MENU_TEXTS.saves.menuLabel },
        { mode: 'mods', label: MENU_TEXTS.mods.menuLabel }
    ]
    if (!appState.isTestEnvironment) options.unshift({ mode: 'test', label: MENU_TEXTS.special.testEnvironment })
    else options.push({ mode: 'delete_test', label: MENU_TEXTS.special.deleteTestFolder(path.basename(CONFIG.TEST_ROOT_PATH)) })
    return options
}

async function askMainMenu() {
    const options = getMainMenuOptions()
    const leaveText = appState.isTestEnvironment ? 'back' : 'exit'
    const drawScreen = () => { screen.clear(); printMainTitle() }
    const renderOption = (option, isSelected) => {
        if (option.mode === 'test') {
            return isSelected ? `${greenText('>')} ${greenText(option.label)}` : `  ${greenText(option.label)}`
        }
        if (option.mode === 'delete_test') {
            return isSelected ? `${redText('>')} ${redText(option.label)}` : `  ${redText(option.label)}`
        }
        return isSelected ? `${purpleText('>')} ${purpleText(option.label)}` : `  ${option.label}`
    }
    const hintText = yellowText('Choose an option') + '\n' + dimText(`Up/Down = move | Enter = select | Esc = ${leaveText}`)
    const chosenOption = await askChoiceWithArrows({ drawScreen, options, renderOption, hintText })
    return chosenOption ? chosenOption.mode : null
}

// ============================================
// LISTA DE JOGOS
// ============================================
function createColumnsFormatter(list, mode) {
    const columns = [
        { color: purpleText, getText: game => game.categories.includes('mods') ? 'mods' : '' },
        { color: yellowText, getText: game => game.categories.includes('configs') ? 'configs' : '' },
        { color: cyanText, getText: game => mode === 'mods' && game.optiScalerPath ? 'optiscaler' : '' },
        { color: greenText, getText: game => game.lastWorkingPatch ? `v${game.lastWorkingPatch.trim()}` : '' }
    ].map(column => ({ ...column, width: Math.max(0, ...list.map(game => column.getText(game).length)) }))
        .filter(column => column.width > 0)
    const countWidth = Math.max(0, ...list.map(game => String(game.items.length).length))
    return game => {
        const separator = dimText(' · ')
        let line = ''
        let hasPreviousText = false
        for (const column of columns) {
            const text = column.getText(game)
            if (column !== columns[0]) line += text && hasPreviousText ? separator : '   '
            line += text ? column.color(text) : ''
            line += ' '.repeat(column.width - text.length)
            if (text) hasPreviousText = true
        }
        const itemCount = game.items.length
        const itemText = `${String(itemCount).padStart(countWidth)} ${itemCount === 1 ? 'item' : 'items'}`
        if (columns.length > 0) line += hasPreviousText ? separator : '   '
        return line + dimText(itemText)
    }
}

function getListForMode(mode) {
    const category = mode === 'saves' ? 'games' : 'mods_configs'
    return database.filter(game => game._category === category)
}

async function askGame(mode) {
    const maxNameLength = database.reduce((max, game) => Math.max(max, game.name.length), 0)
    const paddingWidth = Math.max(maxNameLength + 5, 25)
    const sectionTitle = mode === 'saves' ? 'GAMES' : 'MODS / CONFIGS'
    const list = getListForMode(mode)
    const formatColumns = createColumnsFormatter(list, mode)
    const drawScreen = () => {
        screen.clear()
        printMainTitle(purpleText(MENU_TEXTS[mode].subtitle))
    }
    if (list.length === 0) {
        drawScreen()
        screen.block(yellowText(`[${sectionTitle}]`), dimText('No games in this list.'))
        await waitOrBack('Press enter to go back...')
        return null
    }
    const renderGame = (game, isSelected) => {
        const paddedName = game.name.padEnd(paddingWidth, ' ')
        const pointerText = isSelected ? cyanText('>') : ' '
        const nameText = isSelected ? cyanText(paddedName) : paddedName
        return `${pointerText} ${nameText} ${formatColumns(game)}`
    }
    const hintLines = [
        yellowText('Choose a game'),
        dimText('Up/Down = move | Enter = select | Esc = back')
    ]
    return askChoiceWithArrows({ drawScreen, heading: yellowText(`[${sectionTitle}]`), options: list, renderOption: renderGame, hintText: hintLines.join('\n') })
}

// ============================================
// BACKUP
// ============================================
function getBackupStatusLabel(game) {
    const items = getAllGameItems(game)
    let hasChanges = false
    for (const item of items) {
        const { sourcePath, destPath } = getItemPaths(game, item)
        const sourceExists = fs.existsSync(sourcePath)
        const destExists = fs.existsSync(destPath)
        if (!sourceExists) {
            if (destExists && checkIfItemHasContent(destPath, item.type)) { hasChanges = true; break }
            continue
        }
        if (!destExists) { hasChanges = true; break }
        try {
            const report = analyzeCopy(sourcePath, destPath, {
                newFiles: 0, changedFiles: 0, unchangedFiles: 0, onlyInBackup: 0,
                extraPaths: [], changes: [], sourceRoot: sourcePath, destRoot: destPath, readOnly: true
            }, item.ignore || [])
            if (report.newFiles > 0 || report.changedFiles > 0 || report.onlyInBackup > 0) { hasChanges = true; break }
        } catch (err) { hasChanges = true; break }
    }
    return hasChanges ? null : greenText('(UP TO DATE)')
}

function createBackupRow(game, item) {
    const { sourcePath, destPath, displayName } = getItemPaths(game, item)
    const groupLabel = getItemGroupLabel(game, item)
    const prefix = groupLabel ? `${purpleText(groupLabel)}${dimText(' | ')}` : ''
    const section = item.groupName || 'mods'
    const row = {
        group: toDisplayPath(path.resolve(item.sourceSaveBase)),
        section,
        name: `[${item.type.toUpperCase()}] ${displayName}`,
        displayName, type: item.type, sourcePath, destPath,
        item, ignore: item.ignore || [],
        selectable: false, checked: false
    }
    if (!fs.existsSync(sourcePath)) return { ...row, missing: true, status: prefix + dimText('SOURCE NOT FOUND') }
    try {
        screen.progress(dimText(`    Checking ${displayName}...`))
        const report = analyzeCopy(sourcePath, destPath, { newFiles: 0, changedFiles: 0, unchangedFiles: 0, onlyInBackup: 0, extraPaths: [], changes: [], sourceRoot: sourcePath, destRoot: destPath }, item.ignore || [])
        const parts = [
            report.newFiles > 0 && greenText(`New: ${report.newFiles}`),
            report.changedFiles > 0 && yellowText(`Changed: ${report.changedFiles}`),
            report.onlyInBackup > 0 && redText(`Only in backup: ${report.onlyInBackup}`)
        ].filter(Boolean)
        return {
            ...row, report, changes: report.changes,
            selectable: parts.length > 0,
            checked: report.newFiles + report.changedFiles > 0,
            status: prefix + (parts.length > 0 ? parts.join(dimText(' | ')) : greenText('UP TO DATE'))
        }
    } catch (err) {
        return { ...row, status: prefix + redText(`CAN'T CHECK: ${err.message}`) }
    } finally { screen.clearProgress() }
}

function showNothingToDo(title, rows) {
    screen.clear()
    printSectionTitle(title)
    screen.block(formatRows(rows, getNameWidth(rows)))
    const hasProblems = rows.some(row => !row.report)
    screen.block(hasProblems ? yellowText('Nothing to copy (see the items above).') : greenText('[OK] Everything is up to date.'))
}

async function waitWithDetails(title, results, footer) {
    const nameWidth = getNameWidth(results)
    let showDetails = false
    while (true) {
        screen.prompt([dimText(`D = ${showDetails ? 'hide' : 'show'} details | Enter = continue | Esc = back`), 'Press enter to return to the menu...'])
        const key = await readKeys(keyText => {
            if (KEYS_ENTER.includes(keyText) || KEYS_BACK.includes(keyText)) return 'leave'
            if (keyText.toLowerCase() === 'd') return 'details'
        })
        if (key === 'leave') {
            screen.answer('')
            return
        }
        showDetails = !showDetails
        screen.clear()
        printSectionTitle(title)
        screen.block(formatRows(results, nameWidth, showDetails))
        screen.block(footer)
    }
}

async function executeBackup(game, selectedRows, mirror, allRows) {
    screen.clear()
    printSectionTitle(`Backup - ${game.name.toUpperCase()}`)
    screen.block(yellowText(mirror ? '[MIRRORING...]' : '[COPYING...]'))
    let failedCount = 0
    const results = []
    for (const row of selectedRows) {
        screen.block(
            purpleText(`[${row.type.toUpperCase()}] ${row.displayName}`),
            cyanText(`    From: ${toDisplayPath(row.sourcePath)}`),
            cyanText(`    To:   ${toDisplayPath(row.destPath)}`)
        )
        try {
            if (!fs.existsSync(row.sourcePath)) throw new Error('Source not found')
            if (mirror) row.report.extraPaths.forEach(deletePath)
            makeDirectory(path.dirname(row.destPath))
            const report = syncWithProgress(row.sourcePath, row.destPath, row.ignore || [])
            const deletedText = mirror ? ` | Deleted: ${row.report.onlyInBackup}` : ''
            screen.add(
                greenText('    [OK] Done'),
                dimText(`    New: ${report.newFiles} | Changed: ${report.changedFiles} | Unchanged: ${report.unchangedFiles}${deletedText}`)
            )
            const changes = row.changes
                .filter(change => mirror || change.sign !== '-')
                .map(change => change.sign === '-' ? { ...change, note: 'deleted' } : change)
            results.push({ group: row.group, name: row.name, changes, status: greenText('[OK] Done') })
        } catch (err) {
            failedCount++
            screen.clearProgress()
            screen.add(redText(`    [FAILED] ${err.message}`))
            results.push({ group: row.group, name: row.name, status: redText(`[FAILED] ${err.message}`) })
        }
    }
    const missingRows = allRows.filter(row => row.missing)
    if (missingRows.length > 0) {
        screen.block(
            dimText(`[SKIPPED - NOT FOUND] ${missingRows.length} item(s):`),
            missingRows.map(row => dimText(`    - ${row.displayName}`))
        )
    }
    const finishedText = failedCount > 0 ? redText(`[PROCESS FINISHED WITH ${failedCount} ERROR(S)]`) : greenText('[PROCESS FINISHED]')
    screen.block(finishedText)
    await waitWithDetails(`Backup - ${game.name.toUpperCase()}`, results, finishedText)
}

async function runBackup(game) {
    const drawScreen = () => {
        screen.clear()
        printSectionTitle(`Backup - ${game.name.toUpperCase()}`)
        if (game.groups && game.groups.length > 0) {
            screen.block(formatInstalledGroups(game), getConflictWarning(game))
        }
    }
    drawScreen()
    const rows = getAllGameItems(game).map(item => createBackupRow(game, item))
    if (!rows.some(row => row.selectable)) { showNothingToDo(`Backup - ${game.name.toUpperCase()}`, rows); return true }
    while (true) {
        const choice = await askSelection({
            drawScreen, rows, enterText: 'update', allowMirror: true,
            getSummary: selectedRows =>
                `Selected: ${selectedRows.length} | New: ${sumRows(selectedRows, 'newFiles')} | Changed: ${sumRows(selectedRows, 'changedFiles')} | Only in backup: ${sumRows(selectedRows, 'onlyInBackup')}`
        })
        if (!choice) return 'BACK'
        const deleteCount = choice.mirror ? sumRows(choice.selectedRows, 'onlyInBackup') : 0
        if (deleteCount > 0) {
            screen.block(redText(`[WARNING] Mirror will delete ${deleteCount} file(s) from the backup.`))
            if (!await askYesNoKey(yellowText('Continue?'), 'n')) continue
        }
        await executeBackup(game, choice.selectedRows, choice.mirror, rows)
        return 'BACK'
    }
}

// ============================================
// INSTALL
// ============================================
function analyzeInstall(storedPath, gamePath, report) {
    const storedStat = fs.statSync(storedPath)
    if (storedStat.isDirectory()) {
        for (const entryName of fs.readdirSync(storedPath)) analyzeInstall(path.join(storedPath, entryName), path.join(gamePath, entryName), report)
        return report
    }
    const comparison = compareFileWithBackup(storedPath, gamePath, storedStat)
    if (!comparison.needsCopy) report.unchangedFiles++
    else if (comparison.isNew) {
        report.newFiles++
        report.changes.push(createChange('+', report.storedRoot, storedPath, storedStat))
    } else {
        report.changedFiles++
        report.changes.push(createChange('~', report.storedRoot, storedPath, storedStat))
        if (fs.statSync(gamePath).mtimeMs - storedStat.mtimeMs > MTIME_TOLERANCE_MS) report.newerInGame++
    }
    return report
}

function createInstallRow(game, item) {
    const { storedPath, gamePath, displayName } = getInstallPaths(game, item)
    const groupLabel = getItemGroupLabel(game, item)
    const prefix = groupLabel ? `${purpleText(groupLabel)}${dimText(' | ')}` : ''
    const section = item.groupName || 'mods'
    const row = {
        group: toDisplayPath(gamePath.slice(0, gamePath.length - path.normalize(item.targetPath).length)),
        section,
        name: `[${item.type.toUpperCase()}] ${displayName}`,
        displayName, type: item.type, storedPath, gamePath,
        selectable: false, checked: false
    }
    if (!checkIfItemHasContent(storedPath, item.type)) return { ...row, status: prefix + redText('NOT IN BACKUP') }
    try {
        screen.progress(dimText(`    Checking ${displayName}...`))
        const report = analyzeInstall(storedPath, gamePath, { newFiles: 0, changedFiles: 0, unchangedFiles: 0, newerInGame: 0, changes: [], storedRoot: storedPath })
        const parts = [
            report.newFiles > 0 && greenText(`New: ${report.newFiles}`),
            report.changedFiles > 0 && yellowText(`Replace: ${report.changedFiles}`)
        ].filter(Boolean)
        return {
            ...row, report, changes: report.changes,
            selectable: parts.length > 0,
            checked: parts.length > 0,
            status: prefix + (parts.length > 0 ? parts.join(dimText(' | ')) : greenText('UP TO DATE'))
        }
    } catch (err) {
        return { ...row, status: prefix + redText(`CAN'T CHECK: ${err.message}`) }
    } finally { screen.clearProgress() }
}

function entryKeyOf(row) {
    return `${row._group.name}::direct`
}

function resolveRequirements(game, selectedRows) {
    const selectedKeys = new Set(selectedRows.map(entryKeyOf))
    const required = new Set()
    const addRequirement = reqKey => {
        if (selectedKeys.has(reqKey) || required.has(reqKey)) return
        required.add(reqKey)
        const [groupName] = reqKey.split('::')
        const group = game.groups.find(g => g.name === groupName)
        if (group) group.requires.forEach(r => addRequirement(r.includes('::') ? r : `${r}::direct`))
    }
    for (const row of selectedRows) {
        row._group.requires.forEach(r => addRequirement(r.includes('::') ? r : `${r}::direct`))
    }
    return required
}

function detectSelectionConflicts(game, selectedKeys) {
    const conflicts = []
    for (const group of game.groups) {
        if (!selectedKeys.has(`${group.name}::direct`)) continue
        for (const conflictName of group.conflictsWith) {
            for (const key of selectedKeys) {
                if (key.startsWith(`${conflictName}::`)) conflicts.push(`${group.name} conflicts with ${conflictName}`)
            }
        }
    }
    return [...new Set(conflicts)]
}

async function confirmRemoval(game, items, question) {
    const unsavedRows = items.map(item => {
        const { gamePath, displayName } = getInstallPaths(game, item)
        const storedPath = getItemPaths(game, item, true).destPath
        const row = {
            group: toDisplayPath(gamePath.slice(0, gamePath.length - path.normalize(item.targetPath).length)),
            section: item.groupName || 'mods',
            name: `[${item.type.toUpperCase()}] ${displayName}`,
            displayName, item, gamePath
        }
        const report = analyzeCopy(row.gamePath, storedPath, {
            newFiles: 0, changedFiles: 0, unchangedFiles: 0, onlyInBackup: 0,
            extraPaths: [], changes: [], sourceRoot: row.gamePath, destRoot: storedPath, readOnly: true
        }, item.ignore || [])
        const changes = report.changes.filter(change => change.sign !== '-')
        return { ...row, changes, status: yellowText(`Not in backup: ${changes.length}`) }
    }).filter(row => row.changes.length > 0)

    if (unsavedRows.length > 0) {
        screen.block(yellowText('[NOT IN BACKUP] These files exist only in the game folder, or are different there:'))
        screen.block(formatRows(unsavedRows, getNameWidth(unsavedRows), true))
        const backUpFirst = await askYesNoKey(yellowText('BACKUP this mod to the Jogos folder before removing?'), 'y')
        if (backUpFirst === null) return false
        if (backUpFirst) {
            try {
                for (const row of unsavedRows) {
                    const { destPath } = getItemPaths(game, row.item)
                    if (fs.existsSync(destPath) && fs.readdirSync(destPath).length > 0) {
                        screen.block(yellowText(`[SKIPPED] Backup already exists for ${row.displayName}, not overwriting.`))
                        continue
                    }
                    makeDirectory(path.dirname(destPath))
                    syncWithProgress(row.gamePath, destPath, row.item.ignore || [])
                }
                screen.block(greenText('[OK] Backed up to Jogos'))
            } catch (err) {
                screen.clearProgress()
                screen.block(redText(`[FAILED] ${err.message}. Nothing was removed.`))
                await waitOrBack('Press enter to return to the menu...')
                return false
            }
        }
    }
    return Boolean(await askYesNoKey(yellowText(question), 'n'))
}

function removeItems(game, items) {
    return items.map(item => {
        const { gamePath, displayName } = getInstallPaths(game, item)
        const group = toDisplayPath(gamePath.slice(0, gamePath.length - path.normalize(item.targetPath).length))
        const name = `[${item.type.toUpperCase()}] ${displayName}`
        try {
            const target = path.normalize(item.targetPath)
            if (target === '.' || target.startsWith('..') || path.isAbsolute(target)) throw new Error(`Unsafe targetPath: ${item.targetPath}`)
            deletePath(gamePath)
            return { group, name, status: greenText('[OK] Removed') }
        } catch (err) {
            return { group, name, failed: true, status: redText(`[FAILED] ${err.message}`) }
        }
    })
}

async function installItems(game, itemsToInstall, removed = []) {
    screen.clear()
    printSectionTitle(`INSTALL - ${game.name.toUpperCase()}`)
    let failedCount = 0
    const results = [...removed]
    if (removed.length > 0) screen.block(formatRows(removed, getNameWidth(removed)))
    screen.block(yellowText('[INSTALLING...]'))
    for (const item of itemsToInstall) {
        screen.block(
            purpleText(`[${item.type.toUpperCase()}] ${item.displayName}`),
            cyanText(`    From: ${toDisplayPath(item.storedPath)}`),
            cyanText(`    To:   ${toDisplayPath(item.gamePath)}`)
        )
        try {
            makeDirectory(path.dirname(item.gamePath))
            const report = syncWithProgress(item.storedPath, item.gamePath, item.ignore || [])
            screen.add(
                greenText('    [OK] Installed'),
                dimText(`    New: ${report.newFiles} | Replaced: ${report.changedFiles} | Unchanged: ${report.unchangedFiles}`)
            )
            results.push({ group: item.group, name: item.name, changes: item.changes, status: greenText('[OK] Installed') })
        } catch (err) {
            failedCount++
            screen.clearProgress()
            screen.add(redText(`    [FAILED] ${err.message}`))
            results.push({ group: item.group, name: item.name, status: redText(`[FAILED] ${err.message}`) })
        }
    }
    const finishedText = failedCount > 0 ? redText(`[PROCESS FINISHED WITH ${failedCount} ERROR(S)]`) : greenText('[PROCESS FINISHED]')
    screen.block(finishedText)
    await waitWithDetails(`INSTALL - ${game.name.toUpperCase()}`, results, finishedText)
}

function listOptiScalerFiles(rootFolder, relativeFolder = '') {
    const entries = fs.readdirSync(path.join(rootFolder, relativeFolder), { withFileTypes: true })
    return entries.flatMap(entry => {
        const relativePath = path.join(relativeFolder, entry.name)
        if (entry.isDirectory()) return listOptiScalerFiles(rootFolder, relativePath)
        return entry.name.toLowerCase().endsWith('.7z') ? [] : [relativePath]
    })
}

function runOptiScalerSetup(exeFolder) {
    const command = '"start "OptiScaler Setup" /wait cmd.exe /d /c .\\setup_windows.bat"'
    const result = spawnSync('cmd.exe', ['/d', '/s', '/c', command], { cwd: exeFolder, windowsVerbatimArguments: true })
    if (result.error) throw result.error
}

async function offerOptiScaler(game) {
    if (!game.optiScalerPath) return true
    const sourceFolder = CONFIG.OPTISCALER_FOLDER
    let exeFolder = path.resolve(resolveSaveBase(game.optiScalerPath))
    if (appState.isTestEnvironment) exeFolder = getMirrorPath(exeFolder, '.')
    const isInstalled = fs.existsSync(path.join(exeFolder, 'D3D12_Optiscaler'))
    const hasIniFile = fs.existsSync(path.join(exeFolder, 'OptiScaler.ini'))
    screen.block(
        yellowText('[OPTISCALER] You usually play this game with OptiScaler.'),
        cyanText(`    ${toDisplayPath(exeFolder)}`),
        isInstalled && greenText('    Already installed.'),
        hasIniFile && dimText('    Your OptiScaler.ini will be kept.'),
        dimText('    A CMD window will open for the setup. Close the game first.')
    )
    const questionText = isInstalled ? 'Reinstall OptiScaler?' : 'Install OptiScaler?'
    const answer = await askYesNoKey(yellowText(questionText), isInstalled ? 'n' : 'y')
    if (answer === null) return 'BACK'
    if (!answer) return true
    try {
        if (!fs.existsSync(path.join(sourceFolder, 'setup_windows.bat'))) {
            throw new Error(`setup_windows.bat not found in ${toDisplayPath(sourceFolder)}`)
        }
        const mustExist = !appState.isTestEnvironment && !CONFIG.SKIP_GAME_FOLDER_CHECK
        if (mustExist && !fs.existsSync(exeFolder)) throw new Error(`Game folder not found: ${toDisplayPath(exeFolder)}`)
        const relativePaths = listOptiScalerFiles(sourceFolder)
            .filter(relativePath => !(hasIniFile && relativePath.toLowerCase() === 'optiscaler.ini'))
        const printProgress = createProgressPrinter(relativePaths.length)
        relativePaths.forEach((relativePath, fileIndex) => {
            const sourcePath = path.join(sourceFolder, relativePath)
            const destPath = path.join(exeFolder, relativePath)
            makeDirectory(path.dirname(destPath))
            copyFileKeepingDate(sourcePath, destPath, fs.statSync(sourcePath))
            printProgress(fileIndex + 1)
        })
        screen.clearProgress()
        screen.block(greenText(`    [OK] Copied ${relativePaths.length} files`))
        screen.add(dimText('    Waiting for the setup window to close...'))
        runOptiScalerSetup(exeFolder)
        screen.add(greenText('    [OK] Setup window closed'))
    } catch (err) {
        screen.clearProgress()
        screen.block(redText(`    [FAILED] ${err.message}`))
    }
    return true
}

async function runInstall(game) {
    const drawScreen = () => {
        screen.clear()
        printSectionTitle(`INSTALL - ${game.name.toUpperCase()}`)
        if (game.groups.length > 0) screen.block(formatInstalledGroups(game), getConflictWarning(game))
    }
    drawScreen()

    const skipFolderCheck = appState.isTestEnvironment || CONFIG.SKIP_GAME_FOLDER_CHECK
    const missingBases = skipFolderCheck ? [] : game.sources.filter(source => !fs.existsSync(source.saveBase))
    if (missingBases.length > 0) {
        screen.block(missingBases.map(source => redText(`[ERROR] Game folder not found: ${toDisplayPath(source.saveBase)}`)))
        return true
    }

    const entryRows = []
    for (const group of game.groups) {
        const installed = isGroupInstalled(game, group)
        entryRows.push({
            group: group.name,
            section: group.name,
            name: group.name,
            displayName: group.name,
            _group: group,
            selectable: true,
            checked: installed,
            status: installed ? greenText('installed') : yellowText('not installed')
        })
    }

    const entryChoice = await askSelection({
        drawScreen, rows: entryRows, enterText: 'confirm',
        getSummary: selectedRows => {
            const selectedKeys = new Set(selectedRows.map(entryKeyOf))
            const conflicts = detectSelectionConflicts(game, selectedKeys)
            return [
                `Selected: ${selectedRows.length}`,
                conflicts.length > 0 && redText(`[CONFLICT] ${conflicts.join(' | ')}`)
            ]
        },
        allowEmpty: true
    })
    if (!entryChoice) return 'BACK'

    const selectedKeys = new Set(entryChoice.selectedRows.map(entryKeyOf))
    const conflicts = detectSelectionConflicts(game, selectedKeys)
    if (conflicts.length > 0) {
        screen.block(redText(`[WARNING] Conflicts detected:\n    ${conflicts.join('\n    ')}`))
        if (!await askYesNoKey(yellowText('Install anyway? The game may crash.'), 'n')) return 'BACK'
    }

    const requiredKeys = resolveRequirements(game, entryChoice.selectedRows)
    const chosenItems = []
    const seenItems = new Set()
    const addChosenItem = item => {
        const key = `${item.sourceSaveBase}|${item.targetPath}|${item.subFolder || ''}`
        if (seenItems.has(key)) return
        seenItems.add(key)
        chosenItems.push(item)
    }

    for (const item of game.items) {
        if (!item.groupName) addChosenItem(item)
    }
    for (const row of entryChoice.selectedRows) row._group.items.forEach(addChosenItem)
    for (const reqKey of requiredKeys) {
        const [groupName] = reqKey.split('::')
        const group = game.groups.find(g => g.name === groupName)
        if (group) group.items.forEach(addChosenItem)
    }

    const otherItems = getAllGameItems(game).filter(item => {
        const group = game.groups.find(g => g.name === item.groupName)
        if (!group) return false
        if (selectedKeys.has(`${group.name}::direct`)) return false
        return checkIfItemHasContent(getInstallPaths(game, item).gamePath, item.type)
    })

    const rows = chosenItems.map(item => createInstallRow(game, item))
    let selectedRows = []
    if (rows.some(row => row.selectable)) {
        const choice = await askSelection({
            drawScreen, rows, enterText: 'install',
            allowEmpty: Boolean(game.optiScalerPath) || otherItems.length > 0,
            getSummary: checkedRows => {
                const newerCount = sumRows(checkedRows, 'newerInGame')
                return [
                    `Selected: ${checkedRows.length} | New: ${sumRows(checkedRows, 'newFiles')} | Replace: ${sumRows(checkedRows, 'changedFiles')}`,
                    newerCount > 0 && redText(`\n[WARNING] ${newerCount} file(s) to replace are NEWER in the game folder than in the backup.`),
                    otherItems.length > 0 && yellowText(`\n[SWITCH] ${otherItems.length} item(s) from other groups will be removed first.`)
                ]
            }
        })
        if (!choice) return 'BACK'
        selectedRows = choice.selectedRows
        if (selectedRows.length > 0 && otherItems.length === 0) {
            const answer = await askYesNoKey(yellowText(`Install ${selectedRows.length} item(s) to the game folder? (close the game first)`), 'n')
            if (!answer) return 'BACK'
        }
    } else {
        showNothingToDo(`INSTALL - ${game.name.toUpperCase()}`, rows)
    }

    if (otherItems.length > 0 && !await confirmRemoval(game, otherItems, `Remove ${otherItems.length} item(s) from other groups and continue? (close the game first)`)) return 'BACK'
    if (await offerOptiScaler(game) === 'BACK') return 'BACK'

    const removed = removeItems(game, otherItems)
    const removalFailed = removed.some(result => result.failed)
    if (removalFailed || selectedRows.length === 0) {
        if (removed.length > 0) screen.block(formatRows(removed, getNameWidth(removed)))
        if (removalFailed) screen.block(redText('[STOPPED] Close the game and try again. Nothing was installed.'))
        return true
    }

    await installItems(game, selectedRows, removed)
    return 'BACK'
}

// ============================================
// UNINSTALL
// ============================================
async function runUninstall(game) {
    const drawScreen = () => {
        screen.clear()
        printSectionTitle(`UNINSTALL - ${game.name.toUpperCase()}`)
        screen.block(formatInstalledGroups(game), getConflictWarning(game))
    }
    drawScreen()

    const rows = []
    const defaultItems = game.items
        .filter(item => !item.groupName)
        .filter(item => checkIfItemHasContent(getInstallPaths(game, item).gamePath, item.type))

    if (defaultItems.length > 0) {
        rows.push({
            group: toDisplayPath(path.dirname(getInstallPaths(game, defaultItems[0]).gamePath)),
            section: 'mods',
            name: `[DEFAULT] Mods (${defaultItems.length})`,
            displayName: 'Default Mods',
            items: defaultItems,
            selectable: true,
            checked: false,
            status: cyanText('mods')
        })
    }

    for (const group of game.groups) {
        const directInstalled = group.items
            .filter(item => checkIfItemHasContent(getInstallPaths(game, item).gamePath, item.type))
        if (directInstalled.length > 0) {
            rows.push({
                group: toDisplayPath(path.dirname(getInstallPaths(game, directInstalled[0]).gamePath)),
                section: group.name,
                name: `[GROUP] ${group.name} (${directInstalled.length})`,
                displayName: group.name,
                items: directInstalled,
                selectable: true,
                checked: false,
                status: purpleText(group.name)
            })
        }
    }

    if (rows.length === 0) {
        screen.block(dimText('Nothing is installed.'))
        return true
    }

    while (true) {
        const choice = await askSelection({
            drawScreen, rows, enterText: 'uninstall',
            getSummary: selectedRows => `Selected: ${selectedRows.length}`
        })
        if (!choice) return 'BACK'
        const items = choice.selectedRows.flatMap(row => row.items)
        if (!await confirmRemoval(game, items, `Delete ${items.length} item(s) from the game folder? (close the game first)`)) continue
        const results = removeItems(game, items)
        screen.clear()
        printSectionTitle(`UNINSTALL - ${game.name.toUpperCase()}`)
        screen.block(formatRows(results, getNameWidth(results)))
        return true
    }
}

// ============================================
// MANAGE SAVE
// ============================================
async function confirmSaveChange() {
    screen.block(
        redText('[WARNING] Close the game and turn OFF Steam Cloud for it first.'),
        dimText('    Otherwise Steam can bring the old save back.')
    )
    return askYesNoKey(yellowText('Continue?'), 'n')
}

function archiveCurrentSave({ saveFolder, keepList, backupsFolder, namePrefix, shouldDelete }) {
    const currentFiles = listCurrentSaveFiles(saveFolder, keepList)
    if (currentFiles.length === 0) {
        screen.block(dimText('No current save files to BACKUP.'))
        return
    }
    const zipPath = createSaveZip(saveFolder, currentFiles, backupsFolder, namePrefix)
    screen.block(greenText(`[OK] ${currentFiles.length} file(s) saved to:`), cyanText(`    ${toDisplayPath(zipPath)}`))
    if (!shouldDelete) return
    deleteSaveFiles(saveFolder, currentFiles)
    screen.add(greenText('[OK] Current save removed'))
}

function archiveRestartItems(game, shouldDelete) {
    for (const item of game.items.filter(entry => entry.restartKeep !== undefined)) {
        try {
            const saveFolder = getSaveFolder(item)
            if (!fs.existsSync(saveFolder)) throw new Error(`Save folder not found: ${toDisplayPath(saveFolder)}`)
            archiveCurrentSave({
                saveFolder,
                keepList: item.restartKeep,
                backupsFolder: getOtherSavesFolder(game, item),
                namePrefix: 'save',
                shouldDelete
            })
        } catch (err) {
            screen.block(redText(`[FAILED] ${err.message}`))
        }
    }
}

async function runSaveCopy(game) {
    screen.clear()
    printSectionTitle(`SAVE A COPY - ${game.name.toUpperCase()}`)
    archiveRestartItems(game, false)
    return true
}

function deleteRestartItems(game) {
    for (const item of game.items.filter(entry => entry.restartKeep !== undefined)) {
        try {
            const saveFolder = getSaveFolder(item)
            if (!fs.existsSync(saveFolder)) throw new Error(`Save folder not found: ${toDisplayPath(saveFolder)}`)
            const currentFiles = listCurrentSaveFiles(saveFolder, item.restartKeep)
            deleteSaveFiles(saveFolder, currentFiles)
            screen.block(greenText(`[OK] ${currentFiles.length} file(s) deleted`))
        } catch (err) {
            screen.block(redText(`[FAILED] ${err.message}`))
        }
    }
}

async function runNewGame(game) {
    screen.clear()
    printSectionTitle(`START NEW GAME - ${game.name.toUpperCase()}`)
    if (!await confirmSaveChange()) return 'BACK'
    const keepCopy = await askYesNoKey(yellowText('Keep a copy of the current save?'), 'y')
    if (keepCopy === null) return 'BACK'
    if (keepCopy) archiveRestartItems(game, true)
    else deleteRestartItems(game)
    return true
}

async function runRestoreSave(game) {
    const restartItems = game.items.filter(item => item.restartKeep !== undefined)
    const drawScreen = () => {
        screen.clear()
        printSectionTitle(`RESTORE SAVE - ${game.name.toUpperCase()}`)
    }
    let zipOptions
    try {
        zipOptions = restartItems.flatMap(item => {
            const saveFolder = getSaveFolder(item)
            const backupsFolder = getOtherSavesFolder(game, item)
            if (!fs.existsSync(backupsFolder)) return []
            return fs.readdirSync(backupsFolder)
                .filter(fileName => fileName.toLowerCase().endsWith('.zip'))
                .sort((first, second) => getZipSortKey(second).localeCompare(getZipSortKey(first)) || second.localeCompare(first))
                .map(fileName => ({ item, saveFolder, backupsFolder, fileName }))
        })
    } catch (err) {
        drawScreen()
        screen.block(redText(`[FAILED] ${err.message}`))
        return true
    }
    if (zipOptions.length === 0) {
        drawScreen()
        screen.block(dimText('No saved backups yet.'))
        return true
    }
    const chosenZip = await askChoiceWithArrows({
        drawScreen,
        heading: yellowText('[SAVED BACKUPS]'),
        options: zipOptions,
        renderOption: (option, isSelected) => isSelected ? greenText(`> ${option.fileName}`) : `  ${option.fileName}`,
        hintText: dimText('Up/Down = move | Enter = select | Esc = back')
    })
    if (!chosenZip) return 'BACK'
    if (!await confirmSaveChange()) return 'BACK'
    const { item, saveFolder, backupsFolder, fileName } = chosenZip
    try {
        withTempFolder(tempFolder => {
            runTar(['-x', '-f', path.join(backupsFolder, fileName), '-C', tempFolder])
            const restoredFiles = listCurrentSaveFiles(tempFolder, item.restartKeep)
            if (restoredFiles.length === 0) throw new Error('This zip has no save files.')
            archiveCurrentSave({ saveFolder, keepList: item.restartKeep, backupsFolder, namePrefix: 'current_save', shouldDelete: true })
            copyFiles(tempFolder, saveFolder, restoredFiles)
            screen.block(greenText(`[OK] Restored ${restoredFiles.length} file(s) from ${fileName}`))
        })
    } catch (err) {
        screen.block(redText(`[FAILED] ${err.message}`))
    }
    return true
}

async function runManageSave(mode, game) {
    const actions = { copy: runSaveCopy, restore: runRestoreSave, new_game: runNewGame }
    while (true) {
        const key = await askAction(mode, `MANAGE SAVE - ${game.name.toUpperCase()}`, [
            { key: 'copy', label: 'Save a copy' },
            { key: 'restore', label: 'Restore a copy' },
            { key: 'new_game', label: 'Start new game' }
        ])
        if (!key) return
        if (await actions[key](game) !== 'BACK') await waitOrBack('Press enter to return to the menu...')
    }
}

// ============================================
// MENU DE JOGO
// ============================================
async function askAction(mode, title, options, messages = []) {
    const chosenOption = await askChoiceWithArrows({
        drawScreen: () => {
            screen.clear()
            printMainTitle(purpleText(MENU_TEXTS[mode].subtitle))
            screen.block(messages)
        },
        heading: yellowText(`[${title}]`),
        options,
        renderOption: (option, isSelected) => isSelected ? greenText(`> ${option.label}`) : `  ${option.label}`,
        hintText: dimText('Up/Down = move | Enter = select | Esc = back')
    })
    return chosenOption ? chosenOption.key : null
}

async function runGameMenu(mode, game) {
    let messages = []
    while (true) {
        const conflictWarning = getConflictWarning(game)
        const installedLine = game.groups.length > 0
            ? [formatInstalledGroups(game), conflictWarning].filter(Boolean)
            : []
        const backupStatus = getBackupStatusLabel(game)
        const options = [
            { key: 'backup', label: backupStatus ? `Backup ${backupStatus}` : 'Backup' },
            { key: 'install', label: 'Install' },
            game.groups.length > 0 && { key: 'uninstall', label: 'Uninstall' },
            mode === 'saves' && game.items.some(item => item.restartKeep !== undefined) && { key: 'manage', label: 'Manage save' },
            { key: 'folders', label: 'Open folders' }
        ].filter(Boolean)
        const key = await askAction(mode, game.name.toUpperCase(), options, [...installedLine, ...messages])
        if (!key) return
        messages = []
        if (key === 'folders') messages = openFolders(game)
        else if (key === 'manage') await runManageSave(mode, game)
        else {
            const runAction = { backup: runBackup, install: runInstall, uninstall: runUninstall }[key]
            if (await runAction(game) !== 'BACK') await waitOrBack('Press enter to return to the menu...')
        }
    }
}

// ============================================
// DELETE TEST FOLDER
// ============================================
async function runDeleteTestFolder() {
    screen.clear()
    printSectionTitle('DELETE TEST FOLDER')
    const testRoot = path.resolve(CONFIG.TEST_ROOT_PATH)
    const userProfileFolder = process.env.USERPROFILE || process.env.HOME
    const userProfile = userProfileFolder ? path.resolve(userProfileFolder) : null
    const isDangerousFolder = testRoot === path.parse(testRoot).root
        || (userProfile !== null && (testRoot === userProfile || testRoot === path.join(userProfile, 'Desktop')))
    screen.block(cyanText(toDisplayPath(testRoot)))
    if (isDangerousFolder) {
        screen.block(redText('[ERROR] TEST_ROOT_PATH points to a drive, your user folder or your Desktop. Refusing to delete it.'))
    } else if (!fs.existsSync(testRoot)) {
        screen.block(dimText('The test folder does not exist. Nothing to delete.'))
    } else {
        const fileCount = countFiles(testRoot)
        screen.block(yellowText(`This deletes the whole test folder (${fileCount} file${fileCount === 1 ? '' : 's'}). Official game files are not touched.`))
        const answer = await askYesNoKey(yellowText('Delete the test folder?'), 'n')
        if (answer === null) {
            screen.block(dimText('Delete cancelled.'))
            await waitOrBack('Press enter to return to the menu...')
            return
        }
        if (answer) {
            try {
                deletePath(testRoot)
                screen.block(greenText('[OK] Test folder deleted'))
            } catch (err) {
                screen.block(redText(`[FAILED] ${err.message}`))
            }
        } else {
            screen.block(dimText('Delete cancelled.'))
        }
    }
    await waitOrBack('Press enter to return to the menu...')
}

// ============================================
// MENU CYCLE / MAIN
// ============================================
async function runMenuCycle() {
    while (true) {
        const mode = await askMainMenu()
        if (!mode) {
            if (appState.isTestEnvironment) { appState.isTestEnvironment = false; continue }
            break
        }
        if (mode === 'test') { appState.isTestEnvironment = true; continue }
        if (mode === 'delete_test') { await runDeleteTestFolder(); continue }
        while (true) {
            const game = await askGame(mode)
            if (!game) break
            await runGameMenu(mode, game)
        }
    }
    screen.end()
}

async function main() {
    try {
        await runMenuCycle()
    } catch (err) {
        screen.block(redText(`Erro inesperado: ${err.message}`))
        screen.end()
        process.exit(1)
    }
}

process.on('exit', () => {
    if (process.stdout.isTTY) process.stdout.write(SHOW_CURSOR)
})

main()