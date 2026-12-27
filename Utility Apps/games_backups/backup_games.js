/**
 * ============================================================================
 * 📖 DATABASE.JSON — GUIA RÁPIDO
 * ============================================================================
 * Estrutura: JOGO → "sources" (pastas de origem) → "items" (pastas/ficheiros)
 *
 * JOGO:
 *   name             nome mostrado no menu
 *   folderName       pasta base dentro do repositório de backups
 *   isMod            (opcional) jogo inteiro vai para MODS_BASE_PATH
 *   lastWorkingPatch (opcional, texto) ex: "1.7.3" → mostra v1.7.3
 *   optiScalerPath   (opcional, só mods_configs) pasta do .exe do jogo. O Install pergunta se
 *                    queres instalar o OptiScaler e abre o setup_windows.bat
 *   sources          lista de { saveBase, backupFolder?, items }
 *   categories       (opcional, só mods_configs) "mods" e/ou "configs"
 *
 * SOURCE:
 *   saveBase  pasta de origem (%USERPROFILE% é substituído)
 *   backupFolder  (opcional) pasta extra no destino do backup, entre o subFolder e o targetPath.
 *                 Serve para separar origens diferentes do mesmo jogo (ex: "Game" e "AppData").
 *                 Ex: MODDED/CONFIGS/Game/FactoryGame/Configs. Sem isto, fica como sempre.
 *   items     lista de { type, targetPath, subFolder?, isMod?, displayName? }
 *
 * ITEM:
 *   type         "folder" | "file"
 *   targetPath   caminho dentro do saveBase
 *   subFolder    (opcional) subpasta no destino. Atalhos: "mods" → MODDED/MODS, "configs" → MODDED/CONFIGS.
 *                Qualquer outro texto é usado como caminho (ex: "MODDED/NEW MODS").
 *   isMod        (opcional) sobrepõe o isMod do jogo
 *   displayName  (opcional) nome bonito só na consola
 *
 * LISTAS DO DATABASE: "games" (saves) e "mods_configs" (mods/configs).
 *
 * NAVEGAÇÃO: ↑/↓ mover | Home/End | Enter escolher | Esc/Backspace voltar | Ctrl+C sair
 *
 * MENU PRINCIPAL:
 *   Test Environment        abre este mesmo menu (sem esta opção) em ambiente de teste. Esc = voltar
 *   Save Backups            pasta do jogo → GITHUB_BASE_PATH
 *   Install Save Backups    GITHUB_BASE_PATH → pastas dos saves do jogo
 *   Mods / Configs          pasta do jogo → MODS_BASE_PATH
 *   Install Mods / Configs  MODS_BASE_PATH → pasta do jogo
 *
 * INSTALL: BASE/folderName/subFolder/backupFolder/targetPath → saveBase/targetPath
 *   (BASE = GITHUB_BASE_PATH nos saves, MODS_BASE_PATH nos mods/configs)
 * Só copia o que é novo/diferente. Nunca apaga nada na pasta do jogo.
 *
 * TEST ENVIRONMENT: os ficheiros oficiais só são LIDOS. Tudo o resto acontece dentro de TEST_ROOT_PATH:
 *   backups de saves     → TEST_ROOT_PATH/saves
 *   backups de mods      → TEST_ROOT_PATH/mods_configs
 *   installs (saves/mods)→ lê das pastas oficiais (GITHUB_BASE_PATH / MODS_BASE_PATH) e copia para
 *                          TEST_ROOT_PATH/game_mirror/<disco>_drive/... (cópia do caminho real do jogo)
 *                          Nunca escreve nas pastas reais dos jogos.
 *   Última opção do menu de teste: apaga a pasta TEST_ROOT_PATH inteira (pede confirmação).
 */

'use strict'
const fs = require('fs')
const path = require('path')
const os = require('os')
const crypto = require('crypto')
const util = require('util')
const readline = require('readline')
const { exec, spawnSync } = require('child_process')

const CONFIG = {
    GITHUB_BASE_PATH: `D:/Bibliotecas/Others/GitHub/choukpop-games-saves`,
    MODS_BASE_PATH: `D:/Bibliotecas/Others/Jogos`,
    OPTISCALER_FOLDER: `D:/Bibliotecas/Others/Jogos/Random/Optiscaler`,
    SKIP_GAME_FOLDER_CHECK: false,
    TEST_ROOT_PATH: `C:/Users/ChouKpop/Desktop/backup_test`
}

const MENU_TEXTS = {
    saves: { menuLabel: 'Save Backups', subtitle: 'Backup Games' },
    install_saves: { menuLabel: 'Install Save Backups', subtitle: 'Install Game Saves' },
    mods: { menuLabel: 'Mods / Configs', subtitle: 'Backup Mods / Configs' },
    install: { menuLabel: 'Install Mods / Configs', subtitle: 'Install Mods / Configs' },
    special: {
        testEnvironment: 'Test Environment',
        deleteTestFolder: folderName => `Delete Test Folder (${folderName})`
    }
}

const appState = { isTestEnvironment: false }
const getTestFolder = folderName => path.join(CONFIG.TEST_ROOT_PATH, folderName)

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

const HASH_CHUNK_SIZE = 4 * 1024 * 1024
const MTIME_TOLERANCE_MS = 2000

const c = (hex, text) => process.stdout.isTTY ? util.styleText(hex, text) : text
// CHANGE COLORS
const boldColorText = text => c('#ffffff', text)
// CHANGE COLORS
const greenText = text => c('#4caf50', text)
// CHANGE COLORS
const redText = text => c('#f44336', text)
// CHANGE COLORS
const dimText = text => c('#888888', text)
// CHANGE COLORS
const cyanText = text => c('#00bcd4', text)
// CHANGE COLORS
const yellowText = text => c('#ffeb3b', text)
// CHANGE COLORS
const purpleText = text => c('#9c27b0', text)


/**
 * LAYOUT DA CONSOLA: só este objeto escreve no ecrã.
 *   screen.block(...)  bloco novo: 1 linha vazia antes (exceto no topo do ecrã)
 *   screen.add(...)    fica colado ao bloco anterior
 *   screen.prompt(...) como o block/add, mas o cursor fica à espera na última linha
 * As linhas vazias no início e no fim do texto são removidas. null e false são ignorados.
 */
const screen = (() => {
    let hasContent = false

    const isBlank = line => util.stripVTControlCharacters(line).trim() === ''

    const toLines = parts => {
        const lines = parts
            .flat(Infinity)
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
        clear() {
            console.clear()
            hasContent = false
        },
        block: (...parts) => draw(parts),
        add: (...parts) => draw(parts, { attached: true }),
        prompt: (parts, attached = false) => draw(parts, { attached, lineEnd: ' ' }),
        answer: text => process.stdout.write(text + '\n'),
        progress(text) {
            clearProgress()
            process.stdout.write(text)
        },
        clearProgress,
        end: () => process.stdout.write('\n')
    }
})()

// Lê teclas até o handler devolver algo diferente de undefined
function readKeys(handler) {
    return new Promise(resolve => {
        const onData = receivedText => {
            for (const keyText of receivedText.match(KEY_PATTERN)) {
                if (keyText === '\x03') {
                    screen.end()
                    process.exit(130)
                }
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
                outputChars.push(nextChar)
                index += 2
                continue
            }
            if (currentChar === '"') insideString = false
            index++
            continue
        }

        if (currentChar === '"') {
            insideString = true
            outputChars.push(currentChar)
            index++
            continue
        }

        if (currentChar === '/' && nextChar === '/') {
            while (index < text.length && text[index] !== '\n' && text[index] !== '\r') {
                outputChars.push(' ')
                index++
            }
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

        outputChars.push(currentChar)
        index++
    }

    return JSON.parse(outputChars.join(''))
}

const dbPath = path.join(__dirname, 'database.json')
const parsedDb = parseJsonWithComments(fs.readFileSync(dbPath, 'utf8'))

function failDatabase(message) {
    // CHANGE COLORS
    screen.block(redText(`[DATABASE ERROR] ${message}`))
    screen.end()
    process.exit(1)
}

const resolveSaveBase = saveBase => saveBase.replace('%USERPROFILE%', process.env.USERPROFILE)
const CATEGORY_KEYS = ['mods', 'configs']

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

    game.sources.forEach((source, sourceIndex) => {
        const sourceLabel = `${gameLabel}, source #${sourceIndex + 1}`

        if (typeof source.saveBase !== 'string' || source.saveBase === '') {
            failDatabase(`${sourceLabel} needs a "saveBase".`)
        }
        if (!Array.isArray(source.items) || source.items.length === 0) {
            failDatabase(`${sourceLabel} needs an "items" list with at least one item.`)
        }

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
            items.push({ ...item, sourceSaveBase, sourceIndex, backupFolder: source.backupFolder })
        })
    })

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

    return { ...game, categories, sources, items }
}

const database = (() => {
    const gamesList = (parsedDb.games || []).map(g => normalizeGame({ ...g, _category: 'games' }))
    const modsList = (parsedDb.mods_configs || []).map(g => normalizeGame({ ...g, _category: 'mods_configs' }))
    return [...gamesList, ...modsList]
})()

function printTestBanner() {
    if (!appState.isTestEnvironment) return
    screen.block(
        // CHANGE COLORS
        yellowText('[TEST ENVIRONMENT] Official files are only read. Everything is written to:'),
        // CHANGE COLORS
        dimText(`    ${toDisplayPath(CONFIG.TEST_ROOT_PATH)}`)
    )
}

function printSectionTitle(title) {
    screen.block(
        // CHANGE COLORS
        dimText('// =========================================='),
        // CHANGE COLORS
        dimText('// ') + purpleText(title),
        // CHANGE COLORS
        dimText('// ==========================================')
    )
    printTestBanner()
}

function printSeparator() {
    // CHANGE COLORS
    screen.block(dimText('==========================================='))
}

function waitOrBack(questionText = '') {
    // CHANGE COLORS
    screen.prompt([dimText('Enter = continue | Esc = back'), questionText])

    return readKeys(keyText => {
        if (KEYS_BACK.includes(keyText)) {
            // CHANGE COLORS
            screen.answer(dimText('back'))
            return false
        }
        if (KEYS_ENTER.includes(keyText)) {
            screen.answer('')
            return true
        }
    })
}

// attached = true: pergunta colada à anterior (sem repetir a dica das teclas)
async function askYesNoKey(questionText, defaultAnswer = 'y', attached = false) {
    const hint = defaultAnswer === 'y' ? '[Y/n]' : '[y/N]'
    // CHANGE COLORS
    const hintLine = attached ? null : dimText('y/n = answer | Enter = default | Esc = back')
    // CHANGE COLORS
    screen.prompt([hintLine, `${questionText} ${dimText(hint)}`], attached)

    const result = await readKeys(keyText => {
        if (KEYS_BACK.includes(keyText)) {
            // CHANGE COLORS
            screen.answer(dimText('back'))
            return null
        }
        const key = keyText.toLowerCase()
        if (!KEYS_ENTER.includes(keyText) && key !== 'y' && key !== 'n') return
        const answer = KEYS_ENTER.includes(keyText) ? defaultAnswer : key
        // CHANGE COLORS
        screen.answer(answer === 'y' ? greenText('y') : redText('n'))
        return answer === 'y'
    })
    return result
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
    } catch (e) {
        return false
    }
}

const toDisplayPath = somePath => path.normalize(somePath).replace(/\//g, '\\')

const SUBFOLDER_SHORTCUTS = { mods: 'MODDED/MODS', configs: 'MODDED/CONFIGS' }
const resolveSubFolder = subFolder => SUBFOLDER_SHORTCUTS[String(subFolder).trim().toLowerCase()] || subFolder

function getItemPaths(game, item, isInstall = false) {
    const sourcePath = path.resolve(item.sourceSaveBase, item.targetPath)
    const itemName = path.basename(sourcePath)
    const displayName = item.displayName || itemName
    const isModItem = item.isMod !== undefined ? item.isMod : game.isMod
    const baseDest = getBaseDest(isModItem, isInstall)
    const gameFolder = game.folderName || game.name

    let repoBase = path.normalize(path.join(baseDest, gameFolder))
    if (item.subFolder) repoBase = path.normalize(path.join(repoBase, resolveSubFolder(item.subFolder)))
    if (item.backupFolder) repoBase = path.normalize(path.join(repoBase, item.backupFolder))

    const destPath = path.normalize(path.join(repoBase, item.targetPath))
    return { sourcePath, destPath, itemName, displayName, repoBase, isModItem }
}

function printMainTitle(subtitle) {
    screen.block(
        // CHANGE COLORS
        dimText('==========================================='),
        // CHANGE COLORS
        purpleText('              GAMES MANAGER'),
        // CHANGE COLORS
        dimText('===========================================')
    )
    printTestBanner()
    // CHANGE COLORS
    if (subtitle) screen.block(boldColorText(subtitle))
}

const isSavesMode = mode => mode === 'saves' || mode === 'install_saves'
const isInstallMode = mode => mode === 'install' || mode === 'install_saves'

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
            // CHANGE COLORS
            firstVisibleIndex > 0 && dimText(`  ... ${firstVisibleIndex} more above`),
            options.slice(firstVisibleIndex, endVisibleIndex)
                .map((option, offset) => renderOption(option, firstVisibleIndex + offset === selectedIndex)),
            // CHANGE COLORS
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

function getMainMenuOptions() {
    const options = [
        { mode: 'saves', label: MENU_TEXTS.saves.menuLabel },
        { mode: 'install_saves', label: MENU_TEXTS.install_saves.menuLabel },
        { mode: 'mods', label: MENU_TEXTS.mods.menuLabel },
        { mode: 'install', label: MENU_TEXTS.install.menuLabel }
    ]

    if (!appState.isTestEnvironment) {
        options.unshift({ mode: 'test', label: MENU_TEXTS.special.testEnvironment })
    } else {
        options.push({ mode: 'delete_test', label: MENU_TEXTS.special.deleteTestFolder(path.basename(CONFIG.TEST_ROOT_PATH)) })
    }

    return options
}

async function askMainMenu() {
    const options = getMainMenuOptions()
    const leaveText = appState.isTestEnvironment ? 'back' : 'exit'

    const drawScreen = () => {
        screen.clear()
        printMainTitle()
    }

    const renderOption = (option, isSelected) => {
        if (option.mode === 'test') {
            return isSelected ? `${greenText('>')} ${greenText(option.label)}` : `  ${greenText(option.label)}`
        }
        if (option.mode === 'delete_test') {
            return isSelected ? `${redText('>')} ${redText(option.label)}` : `  ${redText(option.label)}`
        }
        // CHANGE COLORS
        return isSelected ? `${purpleText('>')} ${purpleText(option.label)}` : `  ${option.label}`
    }

    // CHANGE COLORS
    const hintText = yellowText('Choose an option') + '\n' + dimText(`Up/Down = move | Enter = select | Esc = ${leaveText}`)

    const chosenOption = await askChoiceWithArrows({ drawScreen, options, renderOption, hintText })
    return chosenOption ? chosenOption.mode : null
}

function createColumnsFormatter(list, mode) {
    const columns = [
        // CHANGE COLORS
        { color: purpleText, getText: game => game.categories.includes('mods') ? 'mods' : '' },
        // CHANGE COLORS
        { color: yellowText, getText: game => game.categories.includes('configs') ? 'configs' : '' },
        // CHANGE COLORS
        { color: cyanText, getText: game => mode === 'install' && game.optiScalerPath ? 'optiscaler' : '' },
        // CHANGE COLORS
        { color: greenText, getText: game => game.lastWorkingPatch ? `v${game.lastWorkingPatch.trim()}` : '' }
    ]
        .map(column => ({ ...column, width: Math.max(0, ...list.map(game => column.getText(game).length)) }))
        .filter(column => column.width > 0)

    const countWidth = Math.max(0, ...list.map(game => String(game.items.length).length))

    return game => {
        // CHANGE COLORS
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

        // CHANGE COLORS
        return line + dimText(itemText)
    }
}

function getListForMode(mode) {
    const category = isSavesMode(mode) ? 'games' : 'mods_configs'
    return database.filter(game => game._category === category)
}

async function askGame(mode) {
    const maxNameLength = database.reduce((max, game) => Math.max(max, game.name.length), 0)
    const paddingWidth = Math.max(maxNameLength + 5, 25)
    const sectionTitle = isSavesMode(mode) ? 'GAMES' : 'MODS / CONFIGS'
    const actionText = isInstallMode(mode) ? 'install' : 'back up'
    const list = getListForMode(mode)
    const formatColumns = createColumnsFormatter(list, mode)

    const drawScreen = () => {
        screen.clear()
        // CHANGE COLORS
        printMainTitle(purpleText(MENU_TEXTS[mode].subtitle))
    }

    if (list.length === 0) {
        drawScreen()
        // CHANGE COLORS
        screen.block(yellowText(`[${sectionTitle}]`), dimText('No games in this list.'))
        // QUESTIONS / ANSWER
        await waitOrBack('Press enter to go back...')
        return null
    }

    const renderGame = (game, isSelected) => {
        const paddedName = game.name.padEnd(paddingWidth, ' ')
        // CHANGE COLORS
        const pointerText = isSelected ? cyanText('>') : ' '
        // CHANGE COLORS
        const nameText = isSelected ? cyanText(paddedName) : paddedName
        // CHANGE COLORS
        return `${pointerText} ${nameText} ${formatColumns(game)}`
    }

    const hintLines = [
        // QUESTIONS / ANSWER
        // CHANGE COLORS
        yellowText(`Choose the game to ${actionText}`),
        // CHANGE COLORS
        dimText('Up/Down = move | Enter = select | Esc = back')
    ]

    // CHANGE COLORS
    const heading = yellowText(`[${sectionTitle}]`)

    return askChoiceWithArrows({ drawScreen, heading, options: list, renderOption: renderGame, hintText: hintLines.join('\n') })
}

async function checkGameFolder(game) {
    screen.clear()
    printSectionTitle(`BACKUP - ${game.name.toUpperCase()}`)

    let allExist = true
    let previousSourceIndex = -1

    game.items.forEach((item, index) => {
        const isNewSource = item.sourceIndex !== previousSourceIndex
        previousSourceIndex = item.sourceIndex
        const exists = fs.existsSync(path.resolve(item.sourceSaveBase, item.targetPath))
        if (!exists) allExist = false

        screen.block(
            // CHANGE COLORS
            index === 0 && yellowText('[GAME SAVE FOLDERS]'),
            // CHANGE COLORS
            isNewSource && cyanText(toDisplayPath(path.resolve(item.sourceSaveBase))),
            // CHANGE COLORS
            boldColorText(`    ${toDisplayPath(item.targetPath)}`),
            // CHANGE COLORS
            exists ? greenText('    [OK] Folder found') : redText('    [ERROR] Folder not found')
        )
    })

    if (!allExist) {
        // CHANGE COLORS
        screen.block(redText('    Backup cancelled.'))
        // QUESTIONS / ANSWER
        await waitOrBack('Press enter to return to the game list...')
        return 'BACK'
    }
    return true
}

async function checkBackupItems(game) {
    const itemsWithStatus = []

    screen.clear()
    printSectionTitle(`BACKUP - ${game.name.toUpperCase()}`)
    // CHANGE COLORS
    screen.block(yellowText('[CHECKING BACKUP ITEMS]'))

    let previousRepoBase = null

    game.items.forEach((item, index) => {
        const { sourcePath, destPath, itemName, displayName, repoBase } = getItemPaths(game, item)
        const exists = checkIfItemHasContent(destPath, item.type)
        itemsWithStatus.push({ ...item, sourcePath, destPath, itemName, displayName, exists })

        const isNewBase = repoBase !== previousRepoBase
        previousRepoBase = repoBase
        const label = `    [${index + 1}] [${item.type.toUpperCase()}] ${displayName}`

        screen.block(
            // CHANGE COLORS
            isNewBase && cyanText(toDisplayPath(repoBase)),
            // CHANGE COLORS
            exists ? greenText(`${label} - EXISTS`) : redText(`${label} - NOT FOUND`),
            // CHANGE COLORS
            boldColorText(`        ${toDisplayPath(item.targetPath)}`)
        )
    })

    // QUESTIONS / ANSWER
    const proceed = await waitOrBack('Press enter to continue...')
    if (!proceed) return 'BACK'
    return itemsWithStatus
}

async function askDeletePlan(itemsWithStatus, doCopy) {
    const toDelete = []
    if (!doCopy) return toDelete

    if (!itemsWithStatus.some(item => item.exists)) {
        itemsWithStatus.forEach(item => item.action = 'CREATE')
        return toDelete
    }

    screen.clear()
    printSectionTitle('BACKUP SCRIPT')
    // CHANGE COLORS
    screen.block(yellowText('[DELETE OLD BACKUP ITEMS]'))

    for (let index = 0; index < itemsWithStatus.length; index++) {
        const item = itemsWithStatus[index]
        const label = `[${index + 1}] ${item.type.toUpperCase()}: ${item.displayName}`

        if (!item.exists) {
            item.action = 'CREATE'
            // CHANGE COLORS
            screen.block(redText(`${label} - NOT FOUND`), dimText('    [WILL BE CREATED]'))
            continue
        }

        // QUESTIONS / ANSWER
        // CHANGE COLORS
        const shouldDelete = await askYesNoKey(yellowText(label) + '\n' + dimText('Delete?'), 'n')
        if (shouldDelete === null) return 'BACK'
        if (shouldDelete) {
            toDelete.push(item)
            item.action = 'DELETE'
            // CHANGE COLORS
            screen.add(redText('    [TO DELETE]'))
            continue
        }

        // QUESTIONS / ANSWER
        // CHANGE COLORS
        const shouldAdd = await askYesNoKey(dimText('Add missing/changed files only?'), 'n', true)
        if (shouldAdd === null) return 'BACK'
        item.action = shouldAdd ? 'ADD' : 'KEEP'
        // CHANGE COLORS
        screen.add(shouldAdd ? yellowText('    [TO ADD MISSING/CHANGED]') : greenText('    [KEPT]'))
    }
    return toDelete
}

function countFiles(dir) {
    let count = 0
    try {
        for (const file of fs.readdirSync(dir)) {
            const fullPath = path.join(dir, file)
            count += fs.statSync(fullPath).isDirectory() ? countFiles(fullPath) : 1
        }
    } catch (e) { }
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
        // CHANGE COLORS
        screen.progress(dimText(`    Progress: [${processedFiles}/${totalFiles}] ${percent}%${shortNote}`))
    }
}


const makeDirectory = dirPath => fs.mkdirSync(dirPath, { recursive: true })

function copyFileKeepingDate(sourcePath, destPath, sourceStat) {
    fs.copyFileSync(sourcePath, destPath)
    fs.utimesSync(destPath, sourceStat.atime, sourceStat.mtime)
}

const alignFileDate = (destPath, sourceStat) => fs.utimesSync(destPath, sourceStat.atime, sourceStat.mtime)
const deletePath = targetPath => fs.rmSync(targetPath, { recursive: true, force: true })

function copyWithProgress(source, dest) {
    const totalFiles = fs.statSync(source).isDirectory() ? countFiles(source) : 1
    const printProgress = createProgressPrinter(totalFiles)
    let copiedFiles = 0

    const copyRecursive = (sourcePath, destPath) => {
        const sourceStat = fs.statSync(sourcePath)
        if (sourceStat.isDirectory()) {
            if (!fs.existsSync(destPath)) makeDirectory(destPath)
            for (const entryName of fs.readdirSync(sourcePath)) {
                copyRecursive(path.join(sourcePath, entryName), path.join(destPath, entryName))
            }
        } else {
            copyFileKeepingDate(sourcePath, destPath, sourceStat)
            copiedFiles++
            printProgress(copiedFiles)
        }
    }

    printProgress(0, true)
    copyRecursive(source, dest)
    screen.clearProgress()
    return copiedFiles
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
    } finally {
        fs.closeSync(fileDescriptor)
    }

    return hash.digest('hex')
}

function compareFileWithBackup(sourcePath, destPath, sourceStat, onHashStart) {
    if (!fs.existsSync(destPath)) {
        return { needsCopy: true, isNew: true, verifiedByHash: false }
    }

    const destStat = fs.statSync(destPath)
    if (destStat.size !== sourceStat.size) {
        return { needsCopy: true, isNew: false, verifiedByHash: false }
    }
    if (Math.abs(destStat.mtimeMs - sourceStat.mtimeMs) <= MTIME_TOLERANCE_MS) {
        return { needsCopy: false, isNew: false, verifiedByHash: false }
    }

    if (onHashStart) onHashStart()
    const isSameContent = hashFile(sourcePath) === hashFile(destPath)
    return { needsCopy: !isSameContent, isNew: false, verifiedByHash: isSameContent }
}

function syncWithProgress(source, dest) {
    const totalFiles = fs.statSync(source).isDirectory() ? countFiles(source) : 1
    const printProgress = createProgressPrinter(totalFiles)
    const report = { newFiles: 0, changedFiles: 0, unchangedFiles: 0, verifiedByHash: 0, onlyInBackup: 0 }
    let processedFiles = 0

    const syncRecursive = (sourcePath, destPath) => {
        const sourceStat = fs.statSync(sourcePath)

        if (sourceStat.isDirectory()) {
            makeDirectory(destPath)
            const sourceEntries = fs.readdirSync(sourcePath)
            for (const entryName of sourceEntries) {
                syncRecursive(path.join(sourcePath, entryName), path.join(destPath, entryName))
            }
            if (fs.existsSync(destPath)) {
                const sourceEntrySet = new Set(sourceEntries)
                for (const backupEntryName of fs.readdirSync(destPath)) {
                    if (!sourceEntrySet.has(backupEntryName)) report.onlyInBackup++
                }
            }
            return
        }

        const comparison = compareFileWithBackup(
            sourcePath,
            destPath,
            sourceStat,
            () => printProgress(processedFiles, true, `hashing ${path.basename(sourcePath)}`)
        )

        if (comparison.needsCopy) {
            makeDirectory(path.dirname(destPath))
            copyFileKeepingDate(sourcePath, destPath, sourceStat)
            if (comparison.isNew) report.newFiles++
            else report.changedFiles++
        } else {
            report.unchangedFiles++
            if (comparison.verifiedByHash) {
                alignFileDate(destPath, sourceStat)
                report.verifiedByHash++
            }
        }

        processedFiles++
        printProgress(processedFiles)
    }

    printProgress(0, true)
    syncRecursive(source, dest)
    screen.clearProgress()
    return report
}

async function executeBackup(game, itemsWithStatus, toDelete, doCopy) {
    screen.clear()
    printSectionTitle('BACKUP SCRIPT')
    screen.block(
        // CHANGE COLORS
        yellowText('[SUMMARY]'),
        // CHANGE COLORS
        purpleText(`- Game: ${game.name}`),
        // CHANGE COLORS
        cyanText(`- Copy: ${doCopy ? 'Yes' : 'No'}`)
    )

    if (doCopy) {
        // CHANGE COLORS
        const actionColors = { DELETE: redText, CREATE: cyanText, KEEP: greenText, ADD: yellowText }
        screen.block(
            // CHANGE COLORS
            yellowText('[DELETE PLAN]'),
            itemsWithStatus.map((item, index) =>
                (actionColors[item.action] || greenText)(`- [${index + 1}] ${item.type} ${item.displayName} - ${item.action}`))
        )
    }
    printSeparator()

    if (toDelete.length > 0) {
        // CHANGE COLORS
        screen.block(yellowText('[DELETING...]'))
        for (const item of toDelete) {
            if (fs.existsSync(item.destPath)) {
                deletePath(item.destPath)
                // CHANGE COLORS
                screen.add(redText(`- [${item.displayName}] Deleted`))
            } else {
                // CHANGE COLORS
                screen.add(yellowText(`- [${item.displayName}] Not found`))
            }
        }
        printSeparator()
    }

    if (doCopy) {
        // CHANGE COLORS
        screen.block(yellowText('[COPYING...]'))
        for (const item of itemsWithStatus) {
            if (item.action === 'KEEP') {
                // CHANGE COLORS
                screen.block(dimText(`[${item.displayName}] Skipped (KEEP)`))
                continue
            }

            if (!fs.existsSync(item.sourcePath)) {
                // CHANGE COLORS
                screen.block(redText(`[${item.displayName}] ERROR: Source not found`))
                continue
            }

            const destDir = path.dirname(item.destPath)
            if (!fs.existsSync(destDir)) makeDirectory(destDir)

            screen.block(
                // CHANGE COLORS
                purpleText(`[${item.type.toUpperCase()}] ${item.displayName}`),
                // CHANGE COLORS
                cyanText(`    From: ${item.sourcePath}`),
                // CHANGE COLORS
                cyanText(`    To:   ${item.destPath}`)
            )

            try {
                if (item.action === 'ADD') {
                    const report = syncWithProgress(item.sourcePath, item.destPath)
                    screen.add(
                        // CHANGE COLORS
                        greenText('    [OK] Synced'),
                        // CHANGE COLORS
                        dimText(`    New: ${report.newFiles} | Changed: ${report.changedFiles} | Unchanged: ${report.unchangedFiles} (${report.verifiedByHash} verified by hash)`),
                        // CHANGE COLORS
                        report.onlyInBackup > 0 && dimText(`    Only in backup (not touched): ${report.onlyInBackup}`)
                    )
                } else {
                    copyWithProgress(item.sourcePath, item.destPath)
                    // CHANGE COLORS
                    screen.add(greenText('    [OK] Copied'))
                }
            } catch (err) {
                screen.clearProgress()
                // CHANGE COLORS
                screen.add(redText(`    [FAILED] ${err.message}`))
            }
        }
    }

    // CHANGE COLORS
    screen.block(greenText('[PROCESS FINISHED]'))
}

// Pasta comum mais funda de uma lista de pastas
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

// Abre a pasta no Explorador. Devolve a mensagem de erro se a pasta não existir
function openInExplorer(folder) {
    // CHANGE COLORS
    if (!fs.existsSync(folder)) return redText(`[ERROR] Folder not found: ${toDisplayPath(folder)}`)
    exec(`explorer "${folder.replace(/\//g, '\\')}"`)
    return null
}

// Uma pasta por source. No install em Test Environment abre a cópia de teste do jogo
function openGameFolders(game, mode) {
    const useMirror = appState.isTestEnvironment && isInstallMode(mode)

    return game.sources.map((source, sourceIndex) => {
        const folders = game.items
            .filter(item => item.sourceIndex === sourceIndex)
            .map(item => {
                const itemPath = useMirror
                    ? path.resolve(getMirrorPath(item.sourceSaveBase, item.targetPath))
                    : path.resolve(item.sourceSaveBase, item.targetPath)
                return item.type.toLowerCase() === 'folder' ? itemPath : path.dirname(itemPath)
            })
        return openInExplorer(getCommonFolder(folders))
    }).filter(Boolean)
}

function openBackupFolder(game, mode) {
    const folders = game.items.map(item => path.resolve(getItemPaths(game, item, isInstallMode(mode)).repoBase))
    return [openInExplorer(getCommonFolder(folders))].filter(Boolean)
}

// ===== RECOMEÇAR / RESTAURAR SAVE (items com "restartKeep") =====

const OTHER_SAVES_FOLDER = 'Other Saves'
const TAR_COMMAND = process.platform === 'win32'
    ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe')
    : 'bsdtar'

function runTar(args) {
    const result = spawnSync(TAR_COMMAND, args, { windowsHide: true, encoding: 'utf8' })
    if (result.error) throw result.error
    if (result.status !== 0) throw new Error(`tar failed: ${result.stderr.trim()}`)
}

// Todos os ficheiros da pasta, com caminhos relativos separados por "/"
function listRelativeFiles(rootFolder, relativeFolder = '') {
    return fs.readdirSync(path.join(rootFolder, relativeFolder), { withFileTypes: true }).flatMap(entry => {
        const relativePath = relativeFolder ? `${relativeFolder}/${entry.name}` : entry.name
        return entry.isDirectory() ? listRelativeFiles(rootFolder, relativePath) : [relativePath]
    })
}

// Ficheiros do save atual: sem a antiga save_backups, sem arquivos soltos na raiz e sem o que está em restartKeep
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
    try {
        return work(tempFolder)
    } finally {
        fs.rmSync(tempFolder, { recursive: true, force: true })
    }
}

// Cria o .zip e confirma ficheiro a ficheiro. Devolve o caminho do .zip
// Pasta dos .zip: pasta do jogo no GitHub (ou de teste) + "otherSavesFolder" (por defeito "Other Saves")
function getOtherSavesFolder(game, item) {
    return path.resolve(getItemPaths(game, item).repoBase, item.otherSavesFolder || OTHER_SAVES_FOLDER)
}

// Data tirada do nome do .zip (dia_mês_ano_HHhMM), para ordenar a lista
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
    for (let copyNumber = 2; fs.existsSync(zipPath); copyNumber++) {
        zipPath = path.join(backupsFolder, `${baseName}_${copyNumber}.zip`)
    }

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
            if (!fs.existsSync(extracted) || !fs.readFileSync(extracted).equals(original)) {
                throw new Error(`Zip check failed: ${relativePath}`)
            }
        }
        fs.copyFileSync(tempZip, zipPath)
        if (!fs.readFileSync(zipPath).equals(fs.readFileSync(tempZip))) throw new Error('Zip check failed after copy')
        return zipPath
    })
}

// Apaga só os ficheiros dados e as pastas que ficarem vazias por causa disso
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

// Pasta do save. Em Test Environment é uma cópia (criada na primeira vez)
function getSaveFolder(item) {
    const officialFolder = path.resolve(item.sourceSaveBase, item.targetPath)
    if (!appState.isTestEnvironment) return officialFolder

    const mirrorFolder = path.resolve(getMirrorPath(item.sourceSaveBase, item.targetPath))
    if (!fs.existsSync(mirrorFolder) && fs.existsSync(officialFolder)) {
        fs.cpSync(officialFolder, mirrorFolder, { recursive: true, preserveTimestamps: true })
    }
    return mirrorFolder
}

async function confirmSaveChange() {
    screen.block(
        // CHANGE COLORS
        redText('[WARNING] Close the game and turn OFF Steam Cloud for it first.'),
        // CHANGE COLORS
        dimText('    Otherwise Steam can bring the old save back.')
    )
    // QUESTIONS / ANSWER
    // CHANGE COLORS
    return askYesNoKey(yellowText('Continue?'), 'n')
}

// Guarda o save atual num .zip; com shouldDelete também o apaga da pasta do save
function archiveCurrentSave({ saveFolder, keepList, backupsFolder, namePrefix, shouldDelete }) {
    const currentFiles = listCurrentSaveFiles(saveFolder, keepList)
    if (currentFiles.length === 0) {
        // CHANGE COLORS
        screen.block(dimText('No current save files to back up.'))
        return
    }
    const zipPath = createSaveZip(saveFolder, currentFiles, backupsFolder, namePrefix)
    // CHANGE COLORS
    screen.block(greenText(`[OK] ${currentFiles.length} file(s) saved to:`), cyanText(`    ${toDisplayPath(zipPath)}`))
    if (!shouldDelete) return
    deleteSaveFiles(saveFolder, currentFiles)
    // CHANGE COLORS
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
            // CHANGE COLORS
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

async function runRestartSave(game) {
    screen.clear()
    printSectionTitle(`SAVE AND RESTART - ${game.name.toUpperCase()}`)
    const answer = await confirmSaveChange()
    if (!answer) return 'BACK'
    archiveRestartItems(game, true)
    return true
}

async function runDeleteCurrentSave(game) {
    screen.clear()
    printSectionTitle(`DELETE CURRENT SAVE - ${game.name.toUpperCase()}`)
    // CHANGE COLORS
    screen.block(redText('[WARNING] This deletes the current save WITHOUT making a backup.'))
    const answer = await confirmSaveChange()
    if (!answer) return 'BACK'

    for (const item of game.items.filter(entry => entry.restartKeep !== undefined)) {
        try {
            const saveFolder = getSaveFolder(item)
            if (!fs.existsSync(saveFolder)) throw new Error(`Save folder not found: ${toDisplayPath(saveFolder)}`)
            const currentFiles = listCurrentSaveFiles(saveFolder, item.restartKeep)
            deleteSaveFiles(saveFolder, currentFiles)
            // CHANGE COLORS
            screen.block(greenText(`[OK] ${currentFiles.length} file(s) deleted`))
        } catch (err) {
            // CHANGE COLORS
            screen.block(redText(`[FAILED] ${err.message}`))
        }
    }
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
        // CHANGE COLORS
        screen.block(redText(`[FAILED] ${err.message}`))
        return true
    }

    if (zipOptions.length === 0) {
        drawScreen()
        // CHANGE COLORS
        screen.block(dimText('No saved backups yet.'))
        return true
    }

    const chosenZip = await askChoiceWithArrows({
        drawScreen,
        // CHANGE COLORS
        heading: yellowText('[SAVED BACKUPS]'),
        options: zipOptions,
        // CHANGE COLORS
        renderOption: (option, isSelected) => isSelected ? greenText(`> ${option.fileName}`) : `  ${option.fileName}`,
        // CHANGE COLORS
        hintText: dimText('Up/Down = move | Enter = select | Esc = back')
    })
    if (!chosenZip) return 'BACK'

    const answer = await confirmSaveChange()
    if (!answer) return 'BACK'

    const { item, saveFolder, backupsFolder, fileName } = chosenZip
    try {
        withTempFolder(tempFolder => {
            // extrai primeiro: se o .zip estiver estragado, o save atual não é tocado
            runTar(['-x', '-f', path.join(backupsFolder, fileName), '-C', tempFolder])
            const restoredFiles = listCurrentSaveFiles(tempFolder, item.restartKeep)
            if (restoredFiles.length === 0) throw new Error('This zip has no save files.')

            archiveCurrentSave({ saveFolder, keepList: item.restartKeep, backupsFolder, namePrefix: 'current_save', shouldDelete: true })
            copyFiles(tempFolder, saveFolder, restoredFiles)
            // CHANGE COLORS
            screen.block(greenText(`[OK] Restored ${restoredFiles.length} file(s) from ${fileName}`))
        })
    } catch (err) {
        // CHANGE COLORS
        screen.block(redText(`[FAILED] ${err.message}`))
    }
    return true
}

// Compara o oficial com o backup e só copia o que é novo ou diferente. Nunca apaga
async function runReplaceChanged(game) {
    screen.clear()
    printSectionTitle(`REPLACE CHANGED FILES - ${game.name.toUpperCase()}`)
    const totals = { newFiles: 0, changedFiles: 0, unchangedFiles: 0, failed: 0 }

    for (const item of game.items) {
        const { sourcePath, destPath, displayName } = getItemPaths(game, item)
        // CHANGE COLORS
        screen.block(purpleText(`[${item.type.toUpperCase()}] ${displayName}`))

        if (!fs.existsSync(sourcePath)) {
            totals.failed++
            // CHANGE COLORS
            screen.add(redText(`    [ERROR] Source not found: ${toDisplayPath(sourcePath)}`))
            continue
        }

        try {
            makeDirectory(path.dirname(destPath))
            const report = syncWithProgress(sourcePath, destPath)
            screen.clearProgress()
            totals.newFiles += report.newFiles
            totals.changedFiles += report.changedFiles
            totals.unchangedFiles += report.unchangedFiles

            const hasChanges = report.newFiles + report.changedFiles > 0
            screen.add(hasChanges
                // CHANGE COLORS
                ? yellowText(`    [UPDATED] New: ${report.newFiles} | Replaced: ${report.changedFiles} | Unchanged: ${report.unchangedFiles}`)
                // CHANGE COLORS
                : greenText('    [OK] Up to date'))
        } catch (err) {
            totals.failed++
            screen.clearProgress()
            // CHANGE COLORS
            screen.add(redText(`    [FAILED] ${err.message}`))
        }
    }

    printSeparator()
    screen.block(
        `New: ${totals.newFiles} | Replaced: ${totals.changedFiles} | Unchanged: ${totals.unchangedFiles}`,
        // CHANGE COLORS
        totals.failed > 0 && redText(`[WARNING] ${totals.failed} item(s) with errors.`)
    )
    return true
}

// Mini menu do jogo escolhido. Esc volta à lista de jogos
async function runGameMenu(mode, game) {
    const folderName = isSavesMode(mode) ? 'save' : 'mods/configs'
    let actionLabel = isSavesMode(mode) ? 'Back up save' : 'Back up mods/configs'
    if (isInstallMode(mode)) actionLabel = isSavesMode(mode) ? 'Install backup to game' : 'Install mods/configs to game'

    const options = [
        { key: 'action', label: actionLabel },
        { key: 'game_folder', label: `Open ${folderName} folder` },
        { key: 'backup_folder', label: 'Open backup folder' }
    ]
    if (!isInstallMode(mode)) {
        options.splice(1, 0, { key: 'replace_changed', label: `Replace changed ${folderName} files in backup` })
    }
    if (isSavesMode(mode) && game.items.some(item => item.restartKeep !== undefined)) {
        options.push(
            { key: 'copy', label: 'Save a copy' },
            { key: 'restart', label: 'Save and restart' },
            { key: 'restore', label: 'Restore a saved backup' },
            { key: 'delete_save', label: 'Delete current save (no backup)' }
        )
    }
    let errorMessages = []

    while (true) {
        const chosenOption = await askChoiceWithArrows({
            drawScreen: () => {
                screen.clear()
                // CHANGE COLORS
                printMainTitle(purpleText(MENU_TEXTS[mode].subtitle))
                screen.block(errorMessages)
            },
            // CHANGE COLORS
            heading: yellowText(`[${game.name.toUpperCase()}]`),
            options,
            // CHANGE COLORS
            renderOption: (option, isSelected) => isSelected ? greenText(`> ${option.label}`) : `  ${option.label}`,
            // CHANGE COLORS
            hintText: dimText('Up/Down = move | Enter = select | Esc = back')
        })
        if (!chosenOption) return

        errorMessages = []
        if (chosenOption.key === 'game_folder') errorMessages = openGameFolders(game, mode)
        else if (chosenOption.key === 'backup_folder') errorMessages = openBackupFolder(game, mode)
        else {
            let runAction = isInstallMode(mode) ? runInstall : runBackup
            if (chosenOption.key === 'replace_changed') runAction = runReplaceChanged
            if (chosenOption.key === 'copy') runAction = runSaveCopy
            if (chosenOption.key === 'restart') runAction = runRestartSave
            if (chosenOption.key === 'restore') runAction = runRestoreSave
            if (chosenOption.key === 'delete_save') runAction = runDeleteCurrentSave
            const result = await runAction(game)
            // QUESTIONS / ANSWER
            if (result !== 'BACK') await waitOrBack('Press enter to return to the menu...')
        }
    }
}

function getInstallPaths(game, item) {
    const { sourcePath, destPath, displayName } = getItemPaths(game, item, true)
    const gamePath = appState.isTestEnvironment ? getMirrorPath(item.sourceSaveBase, item.targetPath) : sourcePath
    return { storedPath: destPath, gamePath, displayName }
}

function analyzeInstall(storedPath, gamePath, report) {
    const storedStat = fs.statSync(storedPath)

    if (storedStat.isDirectory()) {
        for (const entryName of fs.readdirSync(storedPath)) {
            analyzeInstall(path.join(storedPath, entryName), path.join(gamePath, entryName), report)
        }
        return report
    }

    const comparison = compareFileWithBackup(storedPath, gamePath, storedStat)
    if (!comparison.needsCopy) {
        report.unchangedFiles++
    } else if (comparison.isNew) {
        report.newFiles++
    } else {
        report.changedFiles++
        if (fs.statSync(gamePath).mtimeMs - storedStat.mtimeMs > MTIME_TOLERANCE_MS) report.newerInGame++
    }
    return report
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
        // CHANGE COLORS
        yellowText('[OPTISCALER] You usually play this game with OptiScaler.'),
        // CHANGE COLORS
        cyanText(`    ${toDisplayPath(exeFolder)}`),
        // CHANGE COLORS
        isInstalled && greenText('    Already installed.'),
        // CHANGE COLORS
        hasIniFile && dimText('    Your OptiScaler.ini will be kept.'),
        // CHANGE COLORS
        dimText('    A CMD window will open for the setup. Close the game first.')
    )

    const questionText = isInstalled ? 'Reinstall OptiScaler?' : 'Install OptiScaler?'
    // QUESTIONS / ANSWER
    // CHANGE COLORS
    const answer = await askYesNoKey(yellowText(questionText), isInstalled ? 'n' : 'y')
    if (answer === null) return 'BACK'
    if (!answer) return true

    try {
        if (!fs.existsSync(path.join(sourceFolder, 'setup_windows.bat'))) {
            throw new Error(`setup_windows.bat not found in ${toDisplayPath(sourceFolder)}`)
        }
        const mustExist = !appState.isTestEnvironment && !CONFIG.SKIP_GAME_FOLDER_CHECK
        if (mustExist && !fs.existsSync(exeFolder)) {
            throw new Error(`Game folder not found: ${toDisplayPath(exeFolder)}`)
        }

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
        // CHANGE COLORS
        screen.block(greenText(`    [OK] Copied ${relativePaths.length} files`))

        // CHANGE COLORS
        screen.add(dimText('    Waiting for the setup window to close...'))
        runOptiScalerSetup(exeFolder)
        // CHANGE COLORS
        screen.add(greenText('    [OK] Setup window closed'))
    } catch (err) {
        // CHANGE COLORS
        screen.clearProgress()
        // CHANGE COLORS
        screen.block(redText(`    [FAILED] ${err.message}`))
    }
    return true
}

async function runInstall(game) {
    screen.clear()
    printSectionTitle(`INSTALL - ${game.name.toUpperCase()}`)

    const skipFolderCheck = appState.isTestEnvironment || CONFIG.SKIP_GAME_FOLDER_CHECK
    const missingBases = skipFolderCheck ? [] : game.sources.filter(source => !fs.existsSync(source.saveBase))

    if (missingBases.length > 0) {
        // CHANGE COLORS
        screen.block(missingBases.map(source => redText(`[ERROR] Game folder not found: ${toDisplayPath(source.saveBase)}`)))
        // QUESTIONS / ANSWER
        await waitOrBack('Press enter to return to the game list...')
        return 'BACK'
    }

    // CHANGE COLORS
    screen.block(yellowText('[CHECKING FILES]'))

    const itemsToInstall = []
    const totals = { newFiles: 0, changedFiles: 0, unchangedFiles: 0, newerInGame: 0 }
    let previousSourceIndex = -1

    game.items.forEach((item, index) => {
        const { storedPath, gamePath, displayName } = getInstallPaths(game, item)

        if (item.sourceIndex !== previousSourceIndex) {
            previousSourceIndex = item.sourceIndex
            // CHANGE COLORS
            screen.block(cyanText(toDisplayPath(gamePath.slice(0, gamePath.length - path.normalize(item.targetPath).length))))
        }

        const label = `    [${index + 1}] [${item.type.toUpperCase()}] ${displayName}`

        if (!checkIfItemHasContent(storedPath, item.type)) {
            // CHANGE COLORS
            screen.add(redText(`${label} - NOT IN BACKUP (skip)`))
            // CHANGE COLORS
            screen.add(dimText(`        ${toDisplayPath(storedPath)}`))
            return
        }

        let report
        try {
            report = analyzeInstall(storedPath, gamePath, { newFiles: 0, changedFiles: 0, unchangedFiles: 0, newerInGame: 0 })
        } catch (err) {
            // CHANGE COLORS
            screen.add(redText(`${label} - CAN'T CHECK (skip): ${err.message}`))
            return
        }

        for (const key of Object.keys(totals)) totals[key] += report[key]

        if (report.newFiles + report.changedFiles === 0) {
            // CHANGE COLORS
            screen.add(greenText(`${label} - UP TO DATE`))
            return
        }

        itemsToInstall.push({ type: item.type, storedPath, gamePath, displayName })
        // CHANGE COLORS
        screen.add(yellowText(`${label} - New: ${report.newFiles} | Replace: ${report.changedFiles}`))
    })

    printSeparator()
    screen.block(
        `New: ${totals.newFiles} | Replace: ${totals.changedFiles} | Unchanged: ${totals.unchangedFiles}`,
        // CHANGE COLORS
        totals.newerInGame > 0 && redText(`[WARNING] ${totals.newerInGame} file(s) to replace are NEWER in the game folder than in the backup.`)
    )

    const optiResult = await offerOptiScaler(game)
    if (optiResult === 'BACK') return 'BACK'

    // QUESTIONS / ANSWER
    // CHANGE COLORS
    const answer = await askYesNoKey(yellowText('Install to game folder? (close the game first)'), 'n')
    if (answer === null) return 'BACK'
    if (answer) {
        if (itemsToInstall.length > 0) {
            installItems(game, itemsToInstall)
        } else {
            // CHANGE COLORS
            screen.block(greenText('Everything is already up to date.'))
        }
    }
    return true
}

function installItems(game, itemsToInstall) {
    screen.clear()
    printSectionTitle(`INSTALL - ${game.name.toUpperCase()}`)

    let failedCount = 0
    // CHANGE COLORS
    screen.block(yellowText('[INSTALLING...]'))

    for (const item of itemsToInstall) {
        screen.block(
            // CHANGE COLORS
            purpleText(`[${item.type.toUpperCase()}] ${item.displayName}`),
            // CHANGE COLORS
            cyanText(`    From: ${toDisplayPath(item.storedPath)}`),
            // CHANGE COLORS
            cyanText(`    To:   ${toDisplayPath(item.gamePath)}`)
        )

        try {
            const report = syncWithProgress(item.storedPath, item.gamePath)
            screen.add(
                // CHANGE COLORS
                greenText('    [OK] Installed'),
                // CHANGE COLORS
                dimText(`    New: ${report.newFiles} | Replaced: ${report.changedFiles} | Unchanged: ${report.unchangedFiles}`)
            )
        } catch (err) {
            failedCount++
            screen.clearProgress()
            // CHANGE COLORS
            screen.add(redText(`    [FAILED] ${err.message}`))
        }
    }

    // CHANGE COLORS
    screen.block(failedCount > 0 ? redText(`[PROCESS FINISHED WITH ${failedCount} ERROR(S)]`) : greenText('[PROCESS FINISHED]'))
}

async function runBackup(game) {
    const folderExists = await checkGameFolder(game)
    if (folderExists === 'BACK') return 'BACK'
    if (!folderExists) return true

    // QUESTIONS / ANSWER
    // CHANGE COLORS
    const doCopy = await askYesNoKey(yellowText('Copy files to backup?'), 'y')
    if (doCopy === null) return 'BACK'
    const itemsWithStatus = await checkBackupItems(game)
    if (itemsWithStatus === 'BACK') return 'BACK'
    const toDelete = await askDeletePlan(itemsWithStatus, doCopy)
    if (toDelete === 'BACK') return 'BACK'

    await executeBackup(game, itemsWithStatus, toDelete, doCopy)

    return true
}

async function runDeleteTestFolder() {
    screen.clear()
    printSectionTitle('DELETE TEST FOLDER')

    const testRoot = path.resolve(CONFIG.TEST_ROOT_PATH)
    const userProfileFolder = process.env.USERPROFILE || process.env.HOME
    const userProfile = userProfileFolder ? path.resolve(userProfileFolder) : null
    const isDangerousFolder = testRoot === path.parse(testRoot).root
        || (userProfile !== null && (testRoot === userProfile || testRoot === path.join(userProfile, 'Desktop')))

    // CHANGE COLORS
    screen.block(cyanText(toDisplayPath(testRoot)))

    if (isDangerousFolder) {
        // CHANGE COLORS
        screen.block(redText('[ERROR] TEST_ROOT_PATH points to a drive, your user folder or your Desktop. Refusing to delete it.'))
    } else if (!fs.existsSync(testRoot)) {
        // CHANGE COLORS
        screen.block(dimText('The test folder does not exist. Nothing to delete.'))
    } else {
        const fileCount = countFiles(testRoot)
        // CHANGE COLORS
        screen.block(yellowText(`This deletes the whole test folder (${fileCount} file${fileCount === 1 ? '' : 's'}). Official game files are not touched.`))
        // QUESTIONS / ANSWER
        // CHANGE COLORS
        const answer = await askYesNoKey(yellowText('Delete the test folder?'), 'n')
        if (answer === null) {
            // CHANGE COLORS
            screen.block(dimText('Delete cancelled.'))
            await waitOrBack('Press enter to return to the menu...')
            return
        }
        if (answer) {
            try {
                deletePath(testRoot)
                // CHANGE COLORS
                screen.block(greenText('[OK] Test folder deleted'))
            } catch (err) {
                // CHANGE COLORS
                screen.block(redText(`[FAILED] ${err.message}`))
            }
        } else {
            // CHANGE COLORS
            screen.block(dimText('Delete cancelled.'))
        }
    }

    // QUESTIONS / ANSWER
    await waitOrBack('Press enter to return to the menu...')
}

async function runMenuCycle() {
    while (true) {
        const mode = await askMainMenu()

        if (!mode) {
            if (appState.isTestEnvironment) {
                appState.isTestEnvironment = false
                continue
            }
            break
        }

        if (mode === 'test') {
            appState.isTestEnvironment = true
            continue
        }

        if (mode === 'delete_test') {
            await runDeleteTestFolder()
            continue
        }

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
        // CHANGE COLORS
        screen.block(redText(`Erro inesperado: ${err.message}`))
        screen.end()
        process.exit(1)
    }
}

process.on('exit', () => {
    if (process.stdout.isTTY) process.stdout.write(SHOW_CURSOR)
})

main()