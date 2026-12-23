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
    console.error(redText(`\n[DATABASE ERROR] ${message}\n`))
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
    console.log('')
    // CHANGE COLORS
    console.log(yellowText('[TEST ENVIRONMENT] Official files are only read. Everything is written to:'))
    // CHANGE COLORS
    console.log(dimText(`    ${toDisplayPath(CONFIG.TEST_ROOT_PATH)}`))
}

function printSectionTitle(title) {
    // CHANGE COLORS
    console.log(dimText('// =========================================='))
    // CHANGE COLORS
    console.log(dimText('// ') + purpleText(title))
    // CHANGE COLORS
    console.log(dimText('// =========================================='))
    printTestBanner()
    console.log('')
}

function waitOrBack(questionText = '') {
    return new Promise(resolve => {
        // CHANGE COLORS
        const hintLine = dimText('Enter = continue | Esc = back')
        console.log('')
        if (questionText) {
            // CHANGE COLORS
            process.stdout.write(hintLine + '\n' + questionText + ' ')
        } else {
            process.stdout.write(hintLine + ' ')
        }

        process.stdin.setRawMode(true)
        process.stdin.setEncoding('utf8')
        process.stdin.resume()

        const onKey = ch => {
            if (ch === '\x03') { process.stdout.write('\n'); process.exit(130) }
            if (ch === '\x1b' || ch === '\x7f' || ch === '\b') {
                process.stdin.removeListener('data', onKey)
                process.stdin.setRawMode(false)
                process.stdin.pause()
                process.stdout.write(dimText('back') + '\n')
                resolve(false)
                return
            }
            if (ch === '\r' || ch === '\n') {
                process.stdin.removeListener('data', onKey)
                process.stdin.setRawMode(false)
                process.stdin.pause()
                process.stdout.write('\n')
                resolve(true)
            }
        }
        process.stdin.on('data', onKey)
    })
}

function askYesNoKey(questionText, defaultAnswer = 'y') {
    return new Promise(resolve => {
        const hint = defaultAnswer === 'y' ? '[Y/n]' : '[y/N]'
        // CHANGE COLORS
        const hintLine = dimText('y/n = answer | Enter = default | Esc = back')

        const questionLines = questionText.split('\n')
        const lastQuestionLine = questionLines.pop()
        const fullQuestionText = [...questionLines, lastQuestionLine + ' ' + dimText(hint)].join('\n')

        console.log('')

        // CHANGE COLORS
        process.stdout.write(hintLine + '\n' + fullQuestionText + ' ')

        process.stdin.setRawMode(true)
        process.stdin.setEncoding('utf8')
        process.stdin.resume()

        const onKey = ch => {
            const key = ch.toLowerCase()
            if (ch === '\x03') { process.stdout.write('\n'); process.exit(130) }

            if (ch === '\x1b' || ch === '\x7f' || ch === '\b') {
                process.stdin.removeListener('data', onKey)
                process.stdin.setRawMode(false)
                process.stdin.pause()
                // CHANGE COLORS
                process.stdout.write(dimText('back') + '\n')
                resolve(null)
                return
            }

            if (ch === '\r' || ch === '\n' || key === 'y' || key === 'n') {
                process.stdin.removeListener('data', onKey)
                process.stdin.setRawMode(false)
                process.stdin.pause()

                const answer = (ch === '\r' || ch === '\n') ? defaultAnswer : key
                // CHANGE COLORS
                const answerText = answer === 'y' ? greenText('y') : redText('n')
                process.stdout.write(answerText + '\n')
                resolve(answer === 'y')
            }
        }
        process.stdin.on('data', onKey)
    })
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
    // CHANGE COLORS
    console.log(dimText('==========================================='))
    // CHANGE COLORS
    console.log(purpleText('              GAMES MANAGER'))
    // CHANGE COLORS
    console.log(dimText('==========================================='))
    printTestBanner()
    console.log('')

    if (subtitle) {
        // CHANGE COLORS
        console.log(boldColorText(subtitle))
        console.log('')
    }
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

function askChoiceWithArrows({ drawScreen, options, renderOption, hintText }) {
    return new Promise(resolve => {
        let selectedIndex = 0
        let firstVisibleIndex = 0

        const drawEverything = () => {
            const maxVisibleOptions = Math.max(5, (process.stdout.rows || 30) - SCREEN_ROWS_RESERVED)
            if (selectedIndex < firstVisibleIndex) firstVisibleIndex = selectedIndex
            if (selectedIndex >= firstVisibleIndex + maxVisibleOptions) firstVisibleIndex = selectedIndex - maxVisibleOptions + 1
            const endVisibleIndex = Math.min(options.length, firstVisibleIndex + maxVisibleOptions)

            drawScreen()

            if (firstVisibleIndex > 0) {
                // CHANGE COLORS
                console.log(dimText(`  ... ${firstVisibleIndex} more above`))
            }
            for (let optionIndex = firstVisibleIndex; optionIndex < endVisibleIndex; optionIndex++) {
                console.log(renderOption(options[optionIndex], optionIndex === selectedIndex))
            }
            if (endVisibleIndex < options.length) {
                // CHANGE COLORS
                console.log(dimText(`  ... ${options.length - endVisibleIndex} more below`))
            }

            console.log('')
            console.log(hintText)
        }

        const finish = chosenOption => {
            process.stdin.removeListener('data', onKeyPress)
            process.stdin.setRawMode(false)
            process.stdin.pause()
            process.stdout.write(SHOW_CURSOR)
            resolve(chosenOption)
        }

        const onKeyPress = receivedText => {
            for (const keyText of receivedText.match(KEY_PATTERN)) {
                if (keyText === '\x03') {
                    process.stdout.write(SHOW_CURSOR + '\n')
                    process.exit(130)
                }

                if (KEYS_UP.includes(keyText)) {
                    selectedIndex = (selectedIndex - 1 + options.length) % options.length
                    drawEverything()
                } else if (KEYS_DOWN.includes(keyText)) {
                    selectedIndex = (selectedIndex + 1) % options.length
                    drawEverything()
                } else if (KEYS_FIRST.includes(keyText)) {
                    selectedIndex = 0
                    drawEverything()
                } else if (KEYS_LAST.includes(keyText)) {
                    selectedIndex = options.length - 1
                    drawEverything()
                } else if (KEYS_ENTER.includes(keyText)) {
                    finish(options[selectedIndex])
                    return
                } else if (KEYS_BACK.includes(keyText)) {
                    finish(null)
                    return
                }
            }
        }

        process.stdout.write(HIDE_CURSOR)
        drawEverything()

        process.stdin.setRawMode(true)
        process.stdin.setEncoding('utf8')
        process.stdin.resume()
        process.stdin.on('data', onKeyPress)
    })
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
        console.clear()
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
        console.clear()
        // CHANGE COLORS
        printMainTitle(purpleText(MENU_TEXTS[mode].subtitle))
        // CHANGE COLORS
        console.log(yellowText(`[${sectionTitle}]`))
    }

    if (list.length === 0) {
        drawScreen()
        // CHANGE COLORS
        console.log(dimText('No games in this list.'))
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

    return askChoiceWithArrows({ drawScreen, options: list, renderOption: renderGame, hintText: hintLines.join('\n') })
}

async function checkGameFolder(game) {
    console.clear()
    printSectionTitle(`BACKUP - ${game.name.toUpperCase()}`)
    // CHANGE COLORS
    console.log(yellowText('[GAME SAVE FOLDERS]'))

    let allExist = true
    let previousSourceIndex = -1

    for (const item of game.items) {
        if (item.sourceIndex !== previousSourceIndex) {
            previousSourceIndex = item.sourceIndex
            // CHANGE COLORS
            console.log(cyanText(toDisplayPath(path.resolve(item.sourceSaveBase))))
        }

        const fullSavePath = path.resolve(item.sourceSaveBase, item.targetPath)
        const exists = fs.existsSync(fullSavePath)
        // CHANGE COLORS
        console.log(boldColorText(`    ${toDisplayPath(item.targetPath)}`))

        if (exists) {
            // CHANGE COLORS
            console.log(greenText(`    [OK] Folder found`))
        } else {
            // CHANGE COLORS
            console.log(redText(`    [ERROR] Folder not found`))
            allExist = false
        }
        console.log('')
    }

    if (!allExist) {
        // CHANGE COLORS
        console.log(redText('    Backup cancelled.'))
        // QUESTIONS / ANSWER
        await waitOrBack('Press enter to return to the game list...')
        return 'BACK'
    }
    return true
}

async function checkBackupItems(game) {
    const itemsWithStatus = []

    console.clear()
    printSectionTitle(`BACKUP - ${game.name.toUpperCase()}`)
    // CHANGE COLORS
    console.log(yellowText('[CHECKING BACKUP ITEMS]\n'))

    let previousRepoBase = null

    for (let i = 0; i < game.items.length; i++) {
        const item = game.items[i]
        const { sourcePath, destPath, itemName, displayName, repoBase } = getItemPaths(game, item)
        const exists = checkIfItemHasContent(destPath, item.type)

        itemsWithStatus.push({ ...item, sourcePath, destPath, itemName, displayName, exists })

        if (repoBase !== previousRepoBase) {
            previousRepoBase = repoBase
            // CHANGE COLORS
            console.log(cyanText(toDisplayPath(repoBase)))
        }

        if (exists) {
            // CHANGE COLORS
            console.log(greenText(`    [${i + 1}] [${item.type.toUpperCase()}] ${displayName} - EXISTS`))
        } else {
            // CHANGE COLORS
            console.log(redText(`    [${i + 1}] [${item.type.toUpperCase()}] ${displayName} - NOT FOUND`))
        }
        // CHANGE COLORS
        console.log(boldColorText(`        ${toDisplayPath(item.targetPath)}`))
        console.log('')
    }

    // QUESTIONS / ANSWER
    const proceed = await waitOrBack('Press enter to continue...')
    if (!proceed) return 'BACK'
    return itemsWithStatus
}

async function askDeletePlan(itemsWithStatus, doCopy) {
    const toDelete = []
    if (!doCopy) return toDelete

    const hasAnyExistingItem = itemsWithStatus.some(item => item.exists)
    if (!hasAnyExistingItem) {
        itemsWithStatus.forEach(item => item.action = 'CREATE')
        return toDelete
    }

    console.clear()
    printSectionTitle('BACKUP SCRIPT')
    // CHANGE COLORS
    console.log(yellowText('[DELETE OLD BACKUP ITEMS]\n'))

    for (let i = 0; i < itemsWithStatus.length; i++) {
        const item = itemsWithStatus[i]

        if (item.exists) {
            // QUESTIONS / ANSWER
            // CHANGE COLORS
            const shouldDelete = await askYesNoKey(yellowText(`[${i + 1}] ${item.type.toUpperCase()}: ${item.displayName}`) + '\n' + dimText('Delete?'), 'n')
            if (shouldDelete === null) return 'BACK'
            if (shouldDelete) {
                toDelete.push(item)
                item.action = 'DELETE'
                // CHANGE COLORS
                console.log(redText('    [TO DELETE]'))
            } else {
                // QUESTIONS / ANSWER
                // CHANGE COLORS
                const shouldAdd = await askYesNoKey(dimText('Add missing/changed files only?'), 'n')
                if (shouldAdd === null) return 'BACK'
                if (shouldAdd) {
                    item.action = 'ADD'
                    // CHANGE COLORS
                    console.log(yellowText('    [TO ADD MISSING/CHANGED]'))
                } else {
                    item.action = 'KEEP'
                    // CHANGE COLORS
                    console.log(greenText('    [KEPT]'))
                }
            }
        } else {
            item.action = 'CREATE'
            // CHANGE COLORS
            console.log(redText(`[${i + 1}] ${item.type.toUpperCase()}: ${item.displayName} - NOT FOUND`))
            // CHANGE COLORS
            console.log(dimText('    [WILL BE CREATED]'))
        }
        console.log('')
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
        readline.clearLine(process.stdout, 0)
        readline.cursorTo(process.stdout, 0)
        // CHANGE COLORS
        process.stdout.write(dimText(`    Progress: [${processedFiles}/${totalFiles}] ${percent}%${shortNote}`))
    }
}

function clearProgressLine() {
    readline.clearLine(process.stdout, 0)
    readline.cursorTo(process.stdout, 0)
    process.stdout.write('\r\x1b[K')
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
    clearProgressLine()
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
    clearProgressLine()
    return report
}

async function executeBackup(game, itemsWithStatus, toDelete, doCopy) {
    console.clear()
    printSectionTitle('BACKUP SCRIPT')
    // CHANGE COLORS
    console.log(yellowText('[SUMMARY]'))
    // CHANGE COLORS
    console.log(purpleText(`- Game: ${game.name}`))
    // CHANGE COLORS
    console.log(cyanText(`- Copy: ${doCopy ? 'Yes' : 'No'}`))

    if (doCopy) {
        // CHANGE COLORS
        console.log(yellowText('\n[DELETE PLAN]'))
        itemsWithStatus.forEach((item, index) => {
            // CHANGE COLORS
            let color = greenText
            const action = item.action
            // CHANGE COLORS
            if (action === 'DELETE') color = redText
            // CHANGE COLORS
            else if (action === 'CREATE') color = cyanText
            // CHANGE COLORS
            else if (action === 'KEEP') color = greenText
            // CHANGE COLORS
            else if (action === 'ADD') color = yellowText
            console.log(color(`- [${index + 1}] ${item.type} ${item.displayName} - ${action}`))
        })
    }
    // CHANGE COLORS
    console.log(dimText('\n===========================================\n'))

    if (toDelete.length > 0) {
        // CHANGE COLORS
        console.log(yellowText('[DELETING...]'))
        for (const item of toDelete) {
            if (fs.existsSync(item.destPath)) {
                deletePath(item.destPath)
                // CHANGE COLORS
                console.log(redText(`- [${item.displayName}] ${'Deleted'}`))
            } else {
                // CHANGE COLORS
                console.log(yellowText(`- [${item.displayName}] Not found`))
            }
        }
        // CHANGE COLORS
        console.log(dimText('\n===========================================\n'))
    }

    if (doCopy) {
        // CHANGE COLORS
        console.log(yellowText('[COPYING...]\n'))
        for (const item of itemsWithStatus) {
            if (item.action === 'KEEP') {
                // CHANGE COLORS
                console.log(dimText(`[${item.displayName}] Skipped (KEEP)\n`))
                continue
            }

            if (!fs.existsSync(item.sourcePath)) {
                // CHANGE COLORS
                console.log(redText(`[${item.displayName}] ERROR: Source not found`))
                continue
            }

            const destDir = path.dirname(item.destPath)
            if (!fs.existsSync(destDir)) makeDirectory(destDir)

            // CHANGE COLORS
            console.log(purpleText(`[${item.type.toUpperCase()}] ${item.displayName}`))
            // CHANGE COLORS
            console.log(cyanText(`    From: ${item.sourcePath}`))
            // CHANGE COLORS
            console.log(cyanText(`    To:   ${item.destPath}`))

            try {
                if (item.action === 'ADD') {
                    const report = syncWithProgress(item.sourcePath, item.destPath)
                    // CHANGE COLORS
                    console.log(greenText('    [OK] Synced'))
                    // CHANGE COLORS
                    console.log(dimText(`    New: ${report.newFiles} | Changed: ${report.changedFiles} | Unchanged: ${report.unchangedFiles} (${report.verifiedByHash} verified by hash)`))
                    if (report.onlyInBackup > 0) {
                        // CHANGE COLORS
                        console.log(dimText(`    Only in backup (not touched): ${report.onlyInBackup}`))
                    }
                    console.log('')
                } else {
                    copyWithProgress(item.sourcePath, item.destPath)
                    // CHANGE COLORS
                    console.log(greenText('    [OK] Copied\n'))
                }
            } catch (err) {
                // CHANGE COLORS
                console.log(redText(`    [FAILED] ${err.message}\n`))
            }
        }
    }

    // CHANGE COLORS
    console.log(greenText('[PROCESS FINISHED]'))
    console.log('')
}

async function askOpenBackupFolder(itemsWithStatus) {
    // QUESTIONS / ANSWER
    // CHANGE COLORS
    const openFolder = await askYesNoKey(yellowText('Open backup folder?'), 'n')
    if (openFolder === null) return 'BACK'
    if (openFolder) {
        const isModItem = itemsWithStatus[0].isMod !== undefined ? itemsWithStatus[0].isMod : itemsWithStatus[0]._gameIsMod
        const baseDest = getBaseDest(isModItem)
        const finalRepoBase = itemsWithStatus[0]?.repoBase || baseDest
        exec(`explorer "${finalRepoBase.replace(/\//g, '\\')}"`)
    }
    return true
}

async function askOpenSourceFolder(game) {
    // QUESTIONS / ANSWER
    // CHANGE COLORS
    const openSource = await askYesNoKey(yellowText('Open save/mod/config folder?'), 'n')
    if (openSource === null) return 'BACK'
    if (openSource) {
        for (const source of game.sources) {
            if (fs.existsSync(source.saveBase)) {
                exec(`explorer "${source.saveBase.replace(/\//g, '\\')}"`)
            } else {
                // CHANGE COLORS
                console.log(redText(`    [ERROR] Source folder (saveBase) not found on disk: ${source.saveBase}`))
            }
        }
    }
    return true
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

    // CHANGE COLORS
    console.log(yellowText('[OPTISCALER] You usually play this game with OptiScaler.'))
    // CHANGE COLORS
    console.log(cyanText(`    ${toDisplayPath(exeFolder)}`))
    if (isInstalled) {
        // CHANGE COLORS
        console.log(greenText('    Already installed.'))
    }
    if (hasIniFile) {
        // CHANGE COLORS
        console.log(dimText('    Your OptiScaler.ini will be kept.'))
    }
    // CHANGE COLORS
    console.log(dimText('    A CMD window will open for the setup. Close the game first.'))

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
        clearProgressLine()
        // CHANGE COLORS
        console.log(greenText(`    [OK] Copied ${relativePaths.length} files`))

        // CHANGE COLORS
        console.log(dimText('    Waiting for the setup window to close...'))
        runOptiScalerSetup(exeFolder)
        // CHANGE COLORS
        console.log(greenText('    [OK] Setup window closed'))
    } catch (err) {
        // CHANGE COLORS
        console.log(redText(`\n    [FAILED] ${err.message}`))
    }
    return true
}

async function runInstall(game) {
    console.clear()
    printSectionTitle(`INSTALL - ${game.name.toUpperCase()}`)

    const skipFolderCheck = appState.isTestEnvironment || CONFIG.SKIP_GAME_FOLDER_CHECK
    const missingBases = skipFolderCheck ? [] : game.sources.filter(source => !fs.existsSync(source.saveBase))

    if (missingBases.length > 0) {
        for (const source of missingBases) {
            // CHANGE COLORS
            console.log(redText(`[ERROR] Game folder not found: ${toDisplayPath(source.saveBase)}`))
        }
        // QUESTIONS / ANSWER
        await waitOrBack('Press enter to return to the game list...')
        return 'BACK'
    }

    // CHANGE COLORS
    console.log(yellowText('[CHECKING FILES]'))
    console.log('')

    const itemsToInstall = []
    const totals = { newFiles: 0, changedFiles: 0, unchangedFiles: 0, newerInGame: 0 }
    let previousSourceIndex = -1

    game.items.forEach((item, index) => {
        const { storedPath, gamePath, displayName } = getInstallPaths(game, item)

        if (item.sourceIndex !== previousSourceIndex) {
            if (previousSourceIndex !== -1) console.log('')
            previousSourceIndex = item.sourceIndex
            // CHANGE COLORS
            console.log(cyanText(toDisplayPath(gamePath.slice(0, gamePath.length - path.normalize(item.targetPath).length))))
        }

        const label = `    [${index + 1}] [${item.type.toUpperCase()}] ${displayName}`

        if (!checkIfItemHasContent(storedPath, item.type)) {
            // CHANGE COLORS
            console.log(redText(`${label} - NOT IN BACKUP (skip)`))
            // CHANGE COLORS
            console.log(dimText(`        ${toDisplayPath(storedPath)}`))
            return
        }

        let report
        try {
            report = analyzeInstall(storedPath, gamePath, { newFiles: 0, changedFiles: 0, unchangedFiles: 0, newerInGame: 0 })
        } catch (err) {
            // CHANGE COLORS
            console.log(redText(`${label} - CAN'T CHECK (skip): ${err.message}`))
            return
        }

        for (const key of Object.keys(totals)) totals[key] += report[key]

        if (report.newFiles + report.changedFiles === 0) {
            // CHANGE COLORS
            console.log(greenText(`${label} - UP TO DATE`))
            return
        }

        itemsToInstall.push({ type: item.type, storedPath, gamePath, displayName })
        // CHANGE COLORS
        console.log(yellowText(`${label} - New: ${report.newFiles} | Replace: ${report.changedFiles}`))
    })

    // CHANGE COLORS
    console.log(dimText('\n===========================================\n'))
    console.log(`New: ${totals.newFiles} | Replace: ${totals.changedFiles} | Unchanged: ${totals.unchangedFiles}`)
    if (totals.newerInGame > 0) {
        // CHANGE COLORS
        console.log(redText(`[WARNING] ${totals.newerInGame} file(s) to replace are NEWER in the game folder than in the backup.`))
    }
    console.log('')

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
            console.log('')
            console.log(greenText('Everything is already up to date.'))
        }
    }

    const openResult = await askOpenSourceFolder(game)
    if (openResult === 'BACK') return 'BACK'
    return true
}

function installItems(game, itemsToInstall) {
    console.clear()
    printSectionTitle(`INSTALL - ${game.name.toUpperCase()}`)

    let failedCount = 0
    // CHANGE COLORS
    console.log(yellowText('[INSTALLING...]\n'))

    for (const item of itemsToInstall) {
        // CHANGE COLORS
        console.log(purpleText(`[${item.type.toUpperCase()}] ${item.displayName}`))
        // CHANGE COLORS
        console.log(cyanText(`    From: ${toDisplayPath(item.storedPath)}`))
        // CHANGE COLORS
        console.log(cyanText(`    To:   ${toDisplayPath(item.gamePath)}`))

        try {
            const report = syncWithProgress(item.storedPath, item.gamePath)
            // CHANGE COLORS
            console.log(greenText('    [OK] Installed'))
            // CHANGE COLORS
            console.log(dimText(`    New: ${report.newFiles} | Replaced: ${report.changedFiles} | Unchanged: ${report.unchangedFiles}\n`))
        } catch (err) {
            failedCount++
            // CHANGE COLORS
            console.log(redText(`\n    [FAILED] ${err.message}\n`))
        }
    }

    if (failedCount > 0) {
        // CHANGE COLORS
        console.log(redText(`[PROCESS FINISHED WITH ${failedCount} ERROR(S)]`))
    } else {
        // CHANGE COLORS
        console.log(greenText('[PROCESS FINISHED]'))
    }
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

    itemsWithStatus.forEach(item => item._gameIsMod = game.isMod)

    const openBackupResult = await askOpenBackupFolder(itemsWithStatus)
    if (openBackupResult === 'BACK') return 'BACK'
    const openSourceResult = await askOpenSourceFolder(game)
    if (openSourceResult === 'BACK') return 'BACK'
    return true
}

async function runDeleteTestFolder() {
    console.clear()
    printSectionTitle('DELETE TEST FOLDER')

    const testRoot = path.resolve(CONFIG.TEST_ROOT_PATH)
    const userProfileFolder = process.env.USERPROFILE || process.env.HOME
    const userProfile = userProfileFolder ? path.resolve(userProfileFolder) : null
    const isDangerousFolder = testRoot === path.parse(testRoot).root
        || (userProfile !== null && (testRoot === userProfile || testRoot === path.join(userProfile, 'Desktop')))

    // CHANGE COLORS
    console.log(cyanText(toDisplayPath(testRoot)))

    if (isDangerousFolder) {
        // CHANGE COLORS
        console.log(redText('[ERROR] TEST_ROOT_PATH points to a drive, your user folder or your Desktop. Refusing to delete it.'))
    } else if (!fs.existsSync(testRoot)) {
        // CHANGE COLORS
        console.log(dimText('The test folder does not exist. Nothing to delete.'))
    } else {
        const fileCount = countFiles(testRoot)
        // CHANGE COLORS
        console.log(yellowText(`This deletes the whole test folder (${fileCount} file${fileCount === 1 ? '' : 's'}). Official game files are not touched.`))
        // QUESTIONS / ANSWER
        // CHANGE COLORS
        const answer = await askYesNoKey(yellowText('Delete the test folder?'), 'n')
        if (answer === null) {
            // CHANGE COLORS
            console.log(dimText('Delete cancelled.'))
            await waitOrBack('Press enter to return to the menu...')
            return
        }
        if (answer) {
            try {
                deletePath(testRoot)
                // CHANGE COLORS
                console.log(greenText('[OK] Test folder deleted'))
            } catch (err) {
                // CHANGE COLORS
                console.log(redText(`[FAILED] ${err.message}`))
            }
        } else {
            // CHANGE COLORS
            console.log(dimText('Delete cancelled.'))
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

            const result = isInstallMode(mode) ? await runInstall(game) : await runBackup(game)
            if (result !== 'BACK') break
        }
    }
    console.log('')
}

async function main() {
    try {
        await runMenuCycle()
    } catch (err) {
        // CHANGE COLORS
        console.error(redText(`\nErro inesperado: ${err.message}`))
        console.log('')
        process.exit(1)
    }
}

process.on('exit', () => {
    if (process.stdout.isTTY) process.stdout.write(SHOW_CURSOR)
})

main()