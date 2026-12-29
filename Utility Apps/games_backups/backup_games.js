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
 * LISTAS DE ITENS: Espaço marca/desmarca | A todos | N nenhum | Enter confirma | M espelha (só no Back up)
 *                  D mostra/esconde que ficheiros mudaram (antes e depois de copiar)
 *
 * MENU PRINCIPAL:
 *   Test Environment   abre este mesmo menu (sem esta opção) em ambiente de teste. Esc = voltar
 *   Saves              jogos da lista "games"
 *   Mods / Configs     jogos da lista "mods_configs"
 *
 * MENU DO JOGO:
 *   Back up            pasta do jogo → GITHUB_BASE_PATH (saves) ou MODS_BASE_PATH (mods/configs)
 *                      Enter = copia o que é novo/diferente, não apaga nada
 *                      M     = o mesmo, e apaga do backup o que já não existe no jogo (pede confirmação)
 *   Install            backup → pasta do jogo. Só copia o que é novo/diferente. Nunca apaga nada no jogo
 *   Manage save        só em jogos com "restartKeep": guardar, restaurar ou começar de novo
 *   Open folders       abre a pasta do jogo e a do backup
 *
 * INSTALL: BASE/folderName/subFolder/backupFolder/targetPath → saveBase/targetPath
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
    saves: { menuLabel: 'Saves', subtitle: 'Saves' },
    mods: { menuLabel: 'Mods / Configs', subtitle: 'Mods / Configs' },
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

const colorize = (hex, text) => process.stdout.isTTY ? util.styleText(hex, text) : text
// CHANGE COLORS
const boldColorText = text => colorize('#ffffff', text)
// CHANGE COLORS
const greenText = text => colorize('#4caf50', text)
// CHANGE COLORS
const redText = text => colorize('#f44336', text)
// CHANGE COLORS
const dimText = text => colorize('#888888', text)
// CHANGE COLORS
const cyanText = text => colorize('#00bcd4', text)
// CHANGE COLORS
const yellowText = text => colorize('#ffeb3b', text)
// CHANGE COLORS
const purpleText = text => colorize('#9c27b0', text)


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
    const gamesList = (parsedDb.games || []).map(game => normalizeGame({ ...game, _category: 'games' }))
    const modsList = (parsedDb.mods_configs || []).map(game => normalizeGame({ ...game, _category: 'mods_configs' }))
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
    } catch (err) {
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
        { mode: 'mods', label: MENU_TEXTS.mods.menuLabel }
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
        { color: cyanText, getText: game => mode === 'mods' && game.optiScalerPath ? 'optiscaler' : '' },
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
        yellowText('Choose a game'),
        // CHANGE COLORS
        dimText('Up/Down = move | Enter = select | Esc = back')
    ]

    // CHANGE COLORS
    const heading = yellowText(`[${sectionTitle}]`)

    return askChoiceWithArrows({ drawScreen, heading, options: list, renderOption: renderGame, hintText: hintLines.join('\n') })
}

// ===== LISTA COM SELEÇÃO MÚLTIPLA =====

const DETAILS_LIMIT = 15
const DETAIL_INDENT = ' '.repeat(10)

function formatSize(bytes) {
    const units = ['b', 'kb', 'mb', 'gb']
    let size = bytes
    let unitIndex = 0
    while (size >= 1024 && unitIndex < units.length - 1) {
        size /= 1024
        unitIndex++
    }
    return `${unitIndex === 0 ? size : size.toFixed(1)}${units[unitIndex]}`
}

function formatDate(date) {
    const twoDigits = number => String(number).padStart(2, '0')
    return `${twoDigits(date.getDate())}/${twoDigits(date.getMonth() + 1)} ${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}`
}

// sign: '+' novo | '~' alterado | '-' só existe no backup
function createChange(sign, rootPath, filePath, stat) {
    const name = toDisplayPath(path.relative(rootPath, filePath) || path.basename(filePath))
    return { sign, name, size: stat.size, date: stat.mtime }
}

// Corta o início de caminhos compridos, para a linha não partir
function shortenPath(filePath) {
    const maxLength = Math.max(20, (process.stdout.columns || 120) - DETAIL_INDENT.length - 36)
    return filePath.length > maxLength ? `…${filePath.slice(1 - maxLength)}` : filePath
}

// Coluna onde começam os estados dos itens e as notas dos detalhes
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
        // CHANGE COLORS
        if (change.sign === '+') return DETAIL_INDENT + greenText(text) + dimText(`(new, ${formatSize(change.size)})`)
        // CHANGE COLORS
        if (change.sign === '~') return DETAIL_INDENT + yellowText(text) + dimText(`(changed, ${formatDate(change.date)})`)
        // CHANGE COLORS
        return DETAIL_INDENT + redText(text) + dimText(`(${change.note || 'only in backup'})`)
    })

    const hiddenCount = row.changes.length - DETAILS_LIMIT
    // CHANGE COLORS
    if (hiddenCount > 0) lines.push(DETAIL_INDENT + dimText(`... ${hiddenCount} more`))
    return lines
}

// Cada linha fica ligada ao seu grupo e item, para o scroll
function buildRowLines(rows, cursorRow, nameWidth, showDetails) {
    const statusColumn = getStatusColumn(rows, nameWidth, showDetails)
    const lines = []
    let previousGroup = null

    for (const row of rows) {
        // CHANGE COLORS
        const groupLine = cyanText(row.group)
        const addLine = (text, isHeader = false) => lines.push({ text, row, groupLine, isHeader })

        if (row.group !== previousGroup) {
            if (previousGroup !== null) addLine('', true)
            addLine(groupLine, true)
            previousGroup = row.group
        }

        const isCursor = row === cursorRow
        // CHANGE COLORS
        const pointer = isCursor ? cyanText('>') : ' '
        // CHANGE COLORS
        const checkbox = !row.selectable ? '   ' : row.checked ? greenText('[✓]') : dimText('[ ]')
        const paddedName = row.name.padEnd(statusColumn - 6)
        // CHANGE COLORS
        const name = isCursor ? cyanText(paddedName) : row.selectable ? paddedName : dimText(paddedName)
        addLine(`${pointer} ${checkbox} ${name}${row.status}`)

        if (showDetails && row.changes) formatDetails(row, statusColumn).forEach(text => addLine(text))
    }

    return lines
}

const formatRows = (rows, nameWidth, showDetails = false) =>
    buildRowLines(rows, null, nameWidth, showDetails).map(line => line.text)

const getNameWidth = rows => Math.max(0, ...rows.map(row => row.name.length))

// Devolve { selectedRows, mirror } ou null (Esc)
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

        // mostra o item do cursor e, se couberem, os detalhes dele
        if (cursorEnd >= firstVisibleLine + maxVisible) firstVisibleLine = cursorEnd - maxVisible + 1
        if (cursorStart < firstVisibleLine) firstVisibleLine = cursorStart
        firstVisibleLine = Math.max(0, Math.min(firstVisibleLine, lines.length - maxVisible))
        if (selectedIndex === 0) firstVisibleLine = 0

        const visibleLines = lines.slice(firstVisibleLine, firstVisibleLine + maxVisible)
        const hiddenBelow = lines.length - firstVisibleLine - visibleLines.length
        const selectedRows = getSelectedRows()

        drawScreen()
        screen.block(
            // CHANGE COLORS
            yellowText('[SELECT ITEMS]')
        )
        screen.block(
            // CHANGE COLORS
            firstVisibleLine > 0 && dimText('  ... more above'),
            firstVisibleLine > 0 && !visibleLines[0].isHeader && visibleLines[0].groupLine,
            visibleLines.map(line => line.text),
            // CHANGE COLORS
            hiddenBelow > 0 && dimText('  ... more below')
        )
        screen.block(getSummary(selectedRows))
        screen.block(
            // CHANGE COLORS
            dimText(`Space = check/uncheck | A = all | N = none | D = ${showDetails ? 'hide' : 'show'} details`),
            // CHANGE COLORS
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
        else if (keyText === ' ') {
            const row = rows[selectedIndex]
            if (row.selectable) row.checked = !row.checked
        } else if (key === 'a' || key === 'n') {
            for (const row of rows) row.checked = row.selectable && key === 'a'
        } else if (KEYS_UP.includes(keyText)) selectedIndex = (selectedIndex - 1 + rows.length) % rows.length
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

function countFiles(dir) {
    let count = 0
    try {
        for (const file of fs.readdirSync(dir)) {
            const fullPath = path.join(dir, file)
            count += fs.statSync(fullPath).isDirectory() ? countFiles(fullPath) : 1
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

// Abre a pasta do jogo (uma por source) e a do backup. Em Test Environment usa as cópias de teste, se já existirem
function openFolders(game) {
    const preferTest = (testPath, officialPath) =>
        appState.isTestEnvironment && fs.existsSync(testPath) ? testPath : officialPath

    const gameErrors = game.sources.map((source, sourceIndex) => {
        const folders = game.items
            .filter(item => item.sourceIndex === sourceIndex)
            .map(item => {
                const officialPath = path.resolve(item.sourceSaveBase, item.targetPath)
                const itemPath = preferTest(path.resolve(getMirrorPath(item.sourceSaveBase, item.targetPath)), officialPath)
                return item.type.toLowerCase() === 'folder' ? itemPath : path.dirname(itemPath)
            })
        return openInExplorer(getCommonFolder(folders))
    })

    const getRepoFolder = isInstall =>
        getCommonFolder(game.items.map(item => path.resolve(getItemPaths(game, item, isInstall).repoBase)))

    const backupError = openInExplorer(preferTest(getRepoFolder(false), getRepoFolder(true)))

    return [...gameErrors, backupError].filter(Boolean)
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

function deleteRestartItems(game) {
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
}

async function runNewGame(game) {
    screen.clear()
    printSectionTitle(`START NEW GAME - ${game.name.toUpperCase()}`)
    if (!await confirmSaveChange()) return 'BACK'

    // QUESTIONS / ANSWER
    // CHANGE COLORS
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

// Ecrã final: D volta a desenhar o resumo, com ou sem os ficheiros copiados
async function waitWithDetails(title, results, footer) {
    const nameWidth = getNameWidth(results)
    let showDetails = false

    while (true) {
        // CHANGE COLORS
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

// ===== BACK UP =====

// Compara origem e destino sem copiar nada. extraPaths = o que só existe no destino
function analyzeCopy(sourcePath, destPath, report) {
    const sourceStat = fs.statSync(sourcePath)

    if (sourceStat.isDirectory()) {
        // no Windows os nomes não distinguem maiúsculas de minúsculas
        const normalizeName = name => process.platform === 'win32' ? name.toLowerCase() : name
        const sourceEntries = fs.readdirSync(sourcePath)

        for (const entryName of sourceEntries) {
            analyzeCopy(path.join(sourcePath, entryName), path.join(destPath, entryName), report)
        }

        if (fs.existsSync(destPath)) {
            const sourceNames = new Set(sourceEntries.map(normalizeName))
            for (const entryName of fs.readdirSync(destPath)) {
                if (sourceNames.has(normalizeName(entryName))) continue
                const extraPath = path.join(destPath, entryName)
                const extraStat = fs.statSync(extraPath)
                const isFolder = extraStat.isDirectory()
                const extraFiles = isFolder ? listRelativeFiles(extraPath).map(file => path.join(extraPath, file)) : [extraPath]
                report.onlyInBackup += extraFiles.length
                for (const filePath of extraFiles) {
                    report.changes.push(createChange('-', report.destRoot, filePath, fs.statSync(filePath)))
                }
                report.extraPaths.push(extraPath)
            }
        }
        return report
    }

    const comparison = compareFileWithBackup(sourcePath, destPath, sourceStat)
    if (!comparison.needsCopy) {
        report.unchangedFiles++
        if (comparison.verifiedByHash) alignFileDate(destPath, sourceStat)
    } else {
        if (comparison.isNew) report.newFiles++
        else report.changedFiles++
        report.changes.push(createChange(comparison.isNew ? '+' : '~', report.sourceRoot, sourcePath, sourceStat))
    }
    return report
}

function createBackupRow(game, item) {
    const { sourcePath, destPath, displayName } = getItemPaths(game, item)
    const row = {
        group: toDisplayPath(path.resolve(item.sourceSaveBase)),
        name: `[${item.type.toUpperCase()}] ${displayName}`,
        displayName,
        type: item.type,
        sourcePath,
        destPath,
        selectable: false,
        checked: false
    }

    // CHANGE COLORS
    if (!fs.existsSync(sourcePath)) return { ...row, missing: true, status: dimText('SOURCE NOT FOUND') }

    try {
        screen.progress(dimText(`    Checking ${displayName}...`))
        const report = analyzeCopy(sourcePath, destPath, { newFiles: 0, changedFiles: 0, unchangedFiles: 0, onlyInBackup: 0, extraPaths: [], changes: [], sourceRoot: sourcePath, destRoot: destPath })
        const parts = [
            // CHANGE COLORS
            report.newFiles > 0 && greenText(`New: ${report.newFiles}`),
            // CHANGE COLORS
            report.changedFiles > 0 && yellowText(`Changed: ${report.changedFiles}`),
            // CHANGE COLORS
            report.onlyInBackup > 0 && redText(`Only in backup: ${report.onlyInBackup}`)
        ].filter(Boolean)

        return {
            ...row,
            report,
            changes: report.changes,
            selectable: parts.length > 0,
            checked: report.newFiles + report.changedFiles > 0,
            // CHANGE COLORS
            status: parts.length > 0 ? parts.join(dimText(' | ')) : greenText('UP TO DATE')
        }
    } catch (err) {
        // CHANGE COLORS
        return { ...row, status: redText(`CAN'T CHECK: ${err.message}`) }
    } finally {
        screen.clearProgress()
    }
}

async function executeBackup(game, selectedRows, mirror, allRows) {
    screen.clear()
    printSectionTitle(`BACK UP - ${game.name.toUpperCase()}`)
    // CHANGE COLORS
    screen.block(yellowText(mirror ? '[MIRRORING...]' : '[COPYING...]'))

    let failedCount = 0
    const results = []

    for (const row of selectedRows) {
        screen.block(
            // CHANGE COLORS
            purpleText(`[${row.type.toUpperCase()}] ${row.displayName}`),
            // CHANGE COLORS
            cyanText(`    From: ${toDisplayPath(row.sourcePath)}`),
            // CHANGE COLORS
            cyanText(`    To:   ${toDisplayPath(row.destPath)}`)
        )

        try {
            if (!fs.existsSync(row.sourcePath)) throw new Error('Source not found')
            if (mirror) row.report.extraPaths.forEach(deletePath)
            makeDirectory(path.dirname(row.destPath))
            const report = syncWithProgress(row.sourcePath, row.destPath)
            const deletedText = mirror ? ` | Deleted: ${row.report.onlyInBackup}` : ''
            screen.add(
                // CHANGE COLORS
                greenText('    [OK] Done'),
                // CHANGE COLORS
                dimText(`    New: ${report.newFiles} | Changed: ${report.changedFiles} | Unchanged: ${report.unchangedFiles}${deletedText}`)
            )
            // sem mirror, o que só existe no backup não foi tocado
            const changes = row.changes
                .filter(change => mirror || change.sign !== '-')
                .map(change => change.sign === '-' ? { ...change, note: 'deleted' } : change)
            // CHANGE COLORS
            results.push({ group: row.group, name: row.name, changes, status: greenText('[OK] Done') })
        } catch (err) {
            failedCount++
            screen.clearProgress()
            // CHANGE COLORS
            screen.add(redText(`    [FAILED] ${err.message}`))
            // CHANGE COLORS
            results.push({ group: row.group, name: row.name, status: redText(`[FAILED] ${err.message}`) })
        }
    }

    const missingRows = allRows.filter(row => row.missing)
    if (missingRows.length > 0) {
        screen.block(
            // CHANGE COLORS
            dimText(`[SKIPPED - NOT FOUND] ${missingRows.length} item(s):`),
            // CHANGE COLORS
            missingRows.map(row => dimText(`    - ${row.displayName}`))
        )
    }

    // CHANGE COLORS
    const finishedText = failedCount > 0 ? redText(`[PROCESS FINISHED WITH ${failedCount} ERROR(S)]`) : greenText('[PROCESS FINISHED]')
    screen.block(finishedText)
    await waitWithDetails(`BACK UP - ${game.name.toUpperCase()}`, results, finishedText)
}

// Lista sem nada para escolher
function showNothingToDo(rows) {
    screen.block(formatRows(rows, getNameWidth(rows)))
    const hasProblems = rows.some(row => !row.report)
    // CHANGE COLORS
    screen.block(hasProblems ? yellowText('Nothing to copy (see the items above).') : greenText('[OK] Everything is up to date.'))
}

async function runBackup(game) {
    const drawScreen = () => {
        screen.clear()
        printSectionTitle(`BACK UP - ${game.name.toUpperCase()}`)
    }

    drawScreen()
    const rows = game.items.map(item => createBackupRow(game, item))

    if (!rows.some(row => row.selectable)) {
        showNothingToDo(rows)
        return true
    }

    while (true) {
        const choice = await askSelection({
            drawScreen,
            rows,
            enterText: 'update',
            allowMirror: true,
            getSummary: selectedRows =>
                `Selected: ${selectedRows.length} | New: ${sumRows(selectedRows, 'newFiles')} | Changed: ${sumRows(selectedRows, 'changedFiles')} | Only in backup: ${sumRows(selectedRows, 'onlyInBackup')}`
        })
        if (!choice) return 'BACK'

        const deleteCount = choice.mirror ? sumRows(choice.selectedRows, 'onlyInBackup') : 0
        if (deleteCount > 0) {
            // CHANGE COLORS
            screen.block(redText(`[WARNING] Mirror will delete ${deleteCount} file(s) from the backup.`))
            // QUESTIONS / ANSWER
            // CHANGE COLORS
            if (!await askYesNoKey(yellowText('Continue?'), 'n')) continue
        }

        await executeBackup(game, choice.selectedRows, choice.mirror, rows)
        // o ecrã final já esperou pelo Enter
        return 'BACK'
    }
}

// ===== INSTALL =====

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
        report.changes.push(createChange('+', report.storedRoot, storedPath, storedStat))
    } else {
        report.changedFiles++
        report.changes.push(createChange('~', report.storedRoot, storedPath, storedStat))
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

function createInstallRow(game, item) {
    const { storedPath, gamePath, displayName } = getInstallPaths(game, item)
    const row = {
        group: toDisplayPath(gamePath.slice(0, gamePath.length - path.normalize(item.targetPath).length)),
        name: `[${item.type.toUpperCase()}] ${displayName}`,
        displayName,
        type: item.type,
        storedPath,
        gamePath,
        selectable: false,
        checked: false
    }

    // CHANGE COLORS
    if (!checkIfItemHasContent(storedPath, item.type)) return { ...row, status: redText('NOT IN BACKUP') }

    try {
        screen.progress(dimText(`    Checking ${displayName}...`))
        const report = analyzeInstall(storedPath, gamePath, { newFiles: 0, changedFiles: 0, unchangedFiles: 0, newerInGame: 0, changes: [], storedRoot: storedPath })
        const parts = [
            // CHANGE COLORS
            report.newFiles > 0 && greenText(`New: ${report.newFiles}`),
            // CHANGE COLORS
            report.changedFiles > 0 && yellowText(`Replace: ${report.changedFiles}`)
        ].filter(Boolean)

        return {
            ...row,
            report,
            changes: report.changes,
            selectable: parts.length > 0,
            checked: parts.length > 0,
            // CHANGE COLORS
            status: parts.length > 0 ? parts.join(dimText(' | ')) : greenText('UP TO DATE')
        }
    } catch (err) {
        // CHANGE COLORS
        return { ...row, status: redText(`CAN'T CHECK: ${err.message}`) }
    } finally {
        screen.clearProgress()
    }
}

async function runInstall(game) {
    const drawScreen = () => {
        screen.clear()
        printSectionTitle(`INSTALL - ${game.name.toUpperCase()}`)
    }

    drawScreen()

    const skipFolderCheck = appState.isTestEnvironment || CONFIG.SKIP_GAME_FOLDER_CHECK
    const missingBases = skipFolderCheck ? [] : game.sources.filter(source => !fs.existsSync(source.saveBase))

    if (missingBases.length > 0) {
        // CHANGE COLORS
        screen.block(missingBases.map(source => redText(`[ERROR] Game folder not found: ${toDisplayPath(source.saveBase)}`)))
        return true
    }

    const rows = game.items.map(item => createInstallRow(game, item))
    let selectedRows = []

    if (rows.some(row => row.selectable)) {
        const choice = await askSelection({
            drawScreen,
            rows,
            enterText: 'install',
            // sem nada marcado ainda se pode instalar só o OptiScaler
            allowEmpty: Boolean(game.optiScalerPath),
            getSummary: checkedRows => {
                const newerCount = sumRows(checkedRows, 'newerInGame')
                return [
                    `Selected: ${checkedRows.length} | New: ${sumRows(checkedRows, 'newFiles')} | Replace: ${sumRows(checkedRows, 'changedFiles')}`,
                    // CHANGE COLORS
                    newerCount > 0 && redText(`\n[WARNING] ${newerCount} file(s) to replace are NEWER in the game folder than in the backup.`)
                ]
            }
        })
        if (!choice) return 'BACK'
        selectedRows = choice.selectedRows

        if (selectedRows.length > 0) {
            // QUESTIONS / ANSWER
            // CHANGE COLORS
            const answer = await askYesNoKey(yellowText(`Install ${selectedRows.length} item(s) to the game folder? (close the game first)`), 'n')
            if (!answer) return 'BACK'
        }
    } else {
        showNothingToDo(rows)
    }

    // antes da cópia, para o OptiScaler.ini do backup ficar por cima do da instalação
    if (await offerOptiScaler(game) === 'BACK') return 'BACK'

    if (selectedRows.length === 0) return true
    await installItems(game, selectedRows)
    return 'BACK'
}

async function installItems(game, itemsToInstall) {
    screen.clear()
    printSectionTitle(`INSTALL - ${game.name.toUpperCase()}`)

    let failedCount = 0
    const results = []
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
            makeDirectory(path.dirname(item.gamePath))
            const report = syncWithProgress(item.storedPath, item.gamePath)
            screen.add(
                // CHANGE COLORS
                greenText('    [OK] Installed'),
                // CHANGE COLORS
                dimText(`    New: ${report.newFiles} | Replaced: ${report.changedFiles} | Unchanged: ${report.unchangedFiles}`)
            )
            // CHANGE COLORS
            results.push({ group: item.group, name: item.name, changes: item.changes, status: greenText('[OK] Installed') })
        } catch (err) {
            failedCount++
            screen.clearProgress()
            // CHANGE COLORS
            screen.add(redText(`    [FAILED] ${err.message}`))
            // CHANGE COLORS
            results.push({ group: item.group, name: item.name, status: redText(`[FAILED] ${err.message}`) })
        }
    }

    // CHANGE COLORS
    const finishedText = failedCount > 0 ? redText(`[PROCESS FINISHED WITH ${failedCount} ERROR(S)]`) : greenText('[PROCESS FINISHED]')
    screen.block(finishedText)
    await waitWithDetails(`INSTALL - ${game.name.toUpperCase()}`, results, finishedText)
}

// ===== MENU DO JOGO =====

// Menu simples de opções. Devolve a key escolhida ou null (Esc)
async function askAction(mode, title, options, messages = []) {
    const chosenOption = await askChoiceWithArrows({
        drawScreen: () => {
            screen.clear()
            // CHANGE COLORS
            printMainTitle(purpleText(MENU_TEXTS[mode].subtitle))
            screen.block(messages)
        },
        // CHANGE COLORS
        heading: yellowText(`[${title}]`),
        options,
        // CHANGE COLORS
        renderOption: (option, isSelected) => isSelected ? greenText(`> ${option.label}`) : `  ${option.label}`,
        // CHANGE COLORS
        hintText: dimText('Up/Down = move | Enter = select | Esc = back')
    })
    return chosenOption ? chosenOption.key : null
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

        // QUESTIONS / ANSWER
        if (await actions[key](game) !== 'BACK') await waitOrBack('Press enter to return to the menu...')
    }
}

// Esc volta à lista de jogos
async function runGameMenu(mode, game) {
    const options = [
        { key: 'backup', label: 'Back up' },
        { key: 'install', label: 'Install' },
        mode === 'saves' && game.items.some(item => item.restartKeep !== undefined) && { key: 'manage', label: 'Manage save' },
        { key: 'folders', label: 'Open folders' }
    ].filter(Boolean)

    let messages = []

    while (true) {
        const key = await askAction(mode, game.name.toUpperCase(), options, messages)
        if (!key) return
        messages = []

        if (key === 'folders') messages = openFolders(game)
        else if (key === 'manage') await runManageSave(mode, game)
        else {
            const runAction = key === 'backup' ? runBackup : runInstall
            // QUESTIONS / ANSWER
            if (await runAction(game) !== 'BACK') await waitOrBack('Press enter to return to the menu...')
        }
    }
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