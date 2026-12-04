
/**
 * ============================================================================
 * 📖 GUIA DE USO DO DATABASE.JSON
 * ============================================================================
 * 
 * Este script lê as configurações do ficheiro `database.json`.
 * Sempre que quiseres adicionar um jogo novo ou alterar um caminho, 
 * só precisas de editar o JSON. O código JavaScript não precisa de ser alterado!
 * 
 * ----------------------------------------------------------------------------
 * 🔍 O QUE SIGNIFICA CADA VARIÁVEL (NÍVEL DO JOGO)
 * ----------------------------------------------------------------------------
 * 
 * "id": 
 *   O número que aparece no menu (ex: 1, 2, 3...). 
 *   O ID `0` está reservado para o TEST ENVIRONMENT.
 * 
 * "name": 
 *   O nome que vai aparecer no menu do terminal.
 * 
 * "saveBase": 
 *   A pasta principal onde o jogo guarda os dados no teu PC.
 *   *Dica:* Podes usar `%USERPROFILE%` e o script substitui automaticamente.
 * 
 * "folderName": 
 *   A pasta base do jogo dentro do repositório de backups (Modo Normal).
 *   Ex: "Single Player Games/Story/Hogwarts Legacy".
 * 
 * "isMod": 
 *   (Opcional) Se for `true`, o jogo inteiro é tratado como um Mod. 
 *   Ele vai para a pasta de Mods (MODS_BASE_PATH) em vez do GitHub.
 * 
 * "items": 
 *   Uma lista (array) com as pastas e ficheiros específicos que queres copiar.
 * 
 * ----------------------------------------------------------------------------
 * 📦 O QUE SIGNIFICA CADA VARIÁVEL (NÍVEL DO ITEM)
 * ----------------------------------------------------------------------------
 * 
 * "type": 
 *   Diz ao script se é uma pasta ("folder") ou um ficheiro ("file").
 * 
 * "targetPath": 
 *   O caminho da pasta/ficheiro dentro do `saveBase` do jogo. 
 * 
 * "saveBase": 
 *   (Opcional) Usado se um item específico estiver numa pasta de ORIGEM 
 *   diferente da pasta principal do jogo.
 * 
 * "subFolder": 
 *   (Opcional) Coloca o item dentro de uma subpasta específica 
 *   (ex: "MODS", "CONFIGS"). Útil para separar saves de configs.
 * 
 * "isMod": 
 *   (Opcional) Usado APENAS neste item. Sobrepõe o "isMod" do jogo. 
 *   Se for `true`, este item vai para a pasta de Mods, mesmo que o jogo 
 *   principal seja um save normal.
 * 
 * ----------------------------------------------------------------------------
 * 💡 EXEMPLO PRÁTICO: O JOGO "VALHEIM" (TODOS OS CENÁRIOS)
 * ----------------------------------------------------------------------------
 * 
 * Este exemplo mostra como lidar com saves normais, configs de mods, 
 * e origens diferentes, tudo num só ID.
 * 
 * {
 *     "id": 9,
 *     "name": "Valheim",
 *     "saveBase": "C:/Users/ChouKpop/AppData/LocalLow", // Origem padrão (Saves)
 *     "folderName": "Single Player Games/Survival/Valheim", // Destino padrão (Saves)
 *     "isMod": false, // O jogo principal é um save normal
 *     
 *     "items": [
 *         // 1. CENÁRIO NORMAL: Vai para a pasta de saves padrão
 *         { 
 *             "type": "folder", 
 *             "path": "IronGate/Valheim/characters_local" 
 *         },
 *         
 *         // 2. CENÁRIO NORMAL: Vai para a pasta de saves padrão
 *         { 
 *             "type": "folder", 
 *             "path": "IronGate/Valheim/worlds_local" 
 *         },
 *         
 *         // 3. CENÁRIO COMPLEXO: Origem diferente + Destino de Mod + Subpasta
 *         {
 *             "type": "folder",
 *             // A origem não está no saveBase do jogo, então usamos um saveBase customizado
 *             "saveBase": "C:/Users/ChouKpop/AppData/Roaming/r2modmanPlus-local/Valheim/profiles/Modpack ChouKpop/BepInEx",
 *             "targetPath": "config",
 *             // Força este item a ir para a pasta de Mods (TEST_MODS_BASE_PATH)
 *             "isMod": true, 
 *             // Dentro da pasta do jogo, coloca numa subpasta chamada CONFIGS
 *             "subFolder": "CONFIGS" 
 *         }
 *     ]
 * }
 * 
 * ============================================================================
 */



'use strict'
const fs = require('fs')
const path = require('path')
const util = require('util')
const readline = require('readline')
const { exec } = require('child_process')

// ============================================================================
// CONFIGURAÇÕES GLOBAIS
// ============================================================================
const CONFIG = {
    // Caminhos Reais (Modo Produção)
    GITHUB_BASE_PATH: `D:/Bibliotecas/Others/GitHub/choukpop-games-saves`,
    MODS_BASE_PATH: `D:/Bibliotecas/Others/Jogos`,

    // Modo de Teste
    TEST_MODE: false,
    TEST_BASE_PATH: `C:/Users/ChouKpop/Desktop/test_backups`,
    TEST_MODS_BASE_PATH: `C:/Users/ChouKpop/Desktop/test_backups/mods_configs`
}

// ============================================================================
// CORES (Baseado no ore_estimator.js)
// ============================================================================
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

// ============================================================================
// CARREGAMENTO DO JSON
// ============================================================================
const dbPath = path.join(__dirname, 'database.json')
const parsedDb = JSON.parse(fs.readFileSync(dbPath, 'utf8'))
const database = parsedDb.games

// ============================================================================
// FUNÇÕES AUXILIARES
// ============================================================================
function askText(question) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
    return new Promise(resolve => rl.question(question, answer => { rl.close(); resolve(answer.trim()) }))
}

function askYesNoKey(questionText, defaultAnswer = 'y') {
    return new Promise(resolve => {
        const linesCount = questionText.split('\n').length
        const hint = defaultAnswer === 'y' ? '[Y/n]' : '[y/N]'
        process.stdout.write(questionText + ' ' + dimText(hint) + ' ')

        process.stdin.setRawMode(true)
        process.stdin.setEncoding('utf8')
        process.stdin.resume()

        const onKey = ch => {
            const key = ch.toLowerCase()
            if (ch === '\x03') { process.stdout.write('\n'); process.exit(130) }

            if (ch === '\r' || ch === '\n' || key === 'y' || key === 'n') {
                process.stdin.removeListener('data', onKey)
                process.stdin.setRawMode(false)
                process.stdin.pause()

                const answer = (ch === '\r' || ch === '\n') ? defaultAnswer : key
                let clearCode = linesCount > 1 ? `\x1b[${linesCount - 1}A\r\x1b[J` : '\r\x1b[K'
                const newLines = questionText.split('\n')
                const answerText = answer === 'y' ? greenText('y') : redText('n')
                const answerLine = newLines.pop() + ' ' + dimText(hint) + ' ' + answerText
                const finalText = [...newLines, answerLine].join('\n')

                process.stdout.write(clearCode + finalText + '\n')
                resolve(answer === 'y')
            }
        }
        process.stdin.on('data', onKey)
    })
}

// Função para verificar se a pasta tem conteúdo real
function checkIfItemHasContent(itemPath, itemType) {
    if (!fs.existsSync(itemPath)) return false;
    if (itemType === 'file') return true;

    try {
        const files = fs.readdirSync(itemPath);
        if (files.length === 0) return false;
        for (const file of files) {
            const fullPath = path.join(itemPath, file);
            const stat = fs.statSync(fullPath);
            if (stat.isFile()) return true;
            if (stat.isDirectory() && checkIfItemHasContent(fullPath, 'folder')) return true;
        }
        return false;
    } catch (e) {
        return false;
    }
}

// ============================================================================
// LÓGICA DE CAMINHOS
// ============================================================================
function getItemPaths(game, item, saveBase) {
    const itemSaveBase = item.saveBase ? item.saveBase.replace('%USERPROFILE%', process.env.USERPROFILE) : saveBase
    const sourcePath = path.normalize(path.join(itemSaveBase, item.targetPath))
    const itemName = path.basename(sourcePath)

    // 1. Verifica se o ITEM tem isMod. Se não tiver, usa o isMod do JOGO.
    const isModItem = item.isMod !== undefined ? item.isMod : game.isMod

    // 2. Escolhe a base de destino
    let baseDest;
    if (CONFIG.TEST_MODE) {
        baseDest = isModItem ? CONFIG.TEST_MODS_BASE_PATH : CONFIG.TEST_BASE_PATH;
    } else {
        baseDest = isModItem ? CONFIG.MODS_BASE_PATH : CONFIG.GITHUB_BASE_PATH;
    }

    // 3. Define a pasta do jogo
    // Se for um mod, usa apenas o nome do jogo (ex: "Valheim"). 
    // Se for um save normal, usa o folderName completo (ex: "Single Player Games/Survival/Valheim").
    const gameFolder = isModItem ? game.name : game.folderName
    let repoBase = path.normalize(path.join(baseDest, gameFolder))

    // 4. Se o item tiver uma subFolder (ex: MODS, CONFIGS), adiciona-a
    if (item.subFolder) {
        repoBase = path.normalize(path.join(repoBase, item.subFolder))
    }

    // 5. O destino final inclui o path original do item para manter a hierarquia
    const destPath = path.normalize(path.join(repoBase, item.targetPath))
    
    return { sourcePath, destPath, itemName, repoBase }
}

// ============================================================================
// PÁGINAS DO SCRIPT
// ============================================================================
async function askGameId() {
    console.clear()
    console.log(purpleText('==========================================='))
    console.log(purpleText('           GAME SAVES BACKUP'))
    console.log(purpleText('===========================================\n'))

    console.log(yellowText('[GAMES]'))
    database.forEach(game => {
        const itemCount = game.items.length
        const itemText = itemCount === 1 ? '1 item' : `${itemCount} items`
        const paddedName = game.name.padEnd(25, ' ')
        console.log(`${cyanText(game.id.toString().padEnd(3))} ${paddedName} ${dimText(`(${itemText})`)}`)
    })

    console.log('')
    const gameIdStr = await askText(yellowText('Game ID to back up (enter = exit):') + ' ')

    if (!gameIdStr) return null
    const gameId = parseInt(gameIdStr)
    return database.find(g => g.id === gameId) || null
}

async function checkGameFolder(game) {
    console.clear()
    console.log(purpleText('==========================================='))
    console.log(purpleText(`           BACKUP - ${game.name.toUpperCase()}`))
    console.log(purpleText('===========================================\n'))

    console.log(yellowText('[GAME SAVE FOLDERS]'))

    let allExist = true
    const saveBase = game.saveBase.replace('%USERPROFILE%', process.env.USERPROFILE)

    for (const item of game.items) {
        const itemSaveBase = item.saveBase
            ? item.saveBase.replace('%USERPROFILE%', process.env.USERPROFILE)
            : saveBase
        const fullSavePath = path.join(itemSaveBase, item.targetPath)
        const exists = fs.existsSync(fullSavePath)

        if (exists) {
            console.log(cyanText(`    ${fullSavePath}`))
            console.log(greenText(`    [OK] Folder found\n`))
        } else {
            console.log(cyanText(`    ${fullSavePath}`))
            console.log(redText(`    [ERROR] Folder not found\n`))
            allExist = false
        }
    }

    if (!allExist) {
        console.log(redText('    The script will now close.'))
        await askText(dimText('Press enter to exit...'))
        return false
    }
    return true
}

async function checkBackupItems(game) {
    const saveBase = game.saveBase.replace('%USERPROFILE%', process.env.USERPROFILE)
    const itemsWithStatus = []

    console.clear()
    console.log(purpleText('==========================================='))
    console.log(purpleText(`               BACKUP - ${game.name.toUpperCase()}`))
    console.log(purpleText('===========================================\n'))
    console.log(yellowText('[CHECKING BACKUP ITEMS]\n'))

    for (let i = 0; i < game.items.length; i++) {
        const item = game.items[i]
        const { sourcePath, destPath, itemName } = getItemPaths(game, item, saveBase)
        const exists = checkIfItemHasContent(destPath, item.type)

        itemsWithStatus.push({ ...item, sourcePath, destPath, itemName, exists })

        if (exists) {
            console.log(greenText(`[${i + 1}] [${item.type.toUpperCase()}] ${itemName} - EXISTS`))
            console.log(cyanText(`    ${destPath}`))
        } else {
            console.log(redText(`[${i + 1}] [${item.type.toUpperCase()}] ${itemName} - NOT FOUND`))
            console.log(cyanText(`    ${destPath}`))
        }
        console.log('')
    }

    await askText(dimText('Press enter to continue...'))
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
    console.log(purpleText('==========================================='))
    console.log(purpleText('               BACKUP SCRIPT'))
    console.log(purpleText('===========================================\n'))
    console.log(yellowText('[DELETE OLD BACKUP ITEMS]\n'))

    for (let i = 0; i < itemsWithStatus.length; i++) {
        const item = itemsWithStatus[i]

        if (item.exists) {
            const shouldDelete = await askYesNoKey(yellowText(`[${i + 1}] ${item.type.toUpperCase()}: ${item.itemName}`) + '\n' + dimText('Delete?'), 'y')
            if (shouldDelete) {
                toDelete.push(item)
                item.action = 'DELETE'
                console.log(redText('    [TO DELETE]'))
            } else {
                item.action = 'KEEP'
                console.log(greenText('    [KEPT]'))
            }
        } else {
            item.action = 'CREATE'
            console.log(redText(`[${i + 1}] ${item.type.toUpperCase()}: ${item.itemName} - NOT FOUND`))
            console.log(dimText('    [WILL BE CREATED]'))
        }
        console.log('')
    }
    return toDelete
}

async function executeBackup(itemsWithStatus, toDelete, doCopy) {
    console.clear()
    console.log(purpleText('==========================================='))
    console.log(purpleText('               BACKUP SCRIPT'))
    console.log(purpleText('===========================================\n'))
    console.log(yellowText('[SUMMARY]'))
    console.log(cyanText(`- Copy: ${doCopy ? 'Yes' : 'No'}`))

    if (doCopy) {
        console.log(yellowText('\n[DELETE PLAN]'))
        itemsWithStatus.forEach((item, index) => {
            let color = greenText
            let action = item.action
            if (action === 'DELETE') color = redText
            else if (action === 'CREATE') color = cyanText
            console.log(color(`- [${index + 1}] ${item.type} ${item.itemName} - ${action}`))
        })
    }
    console.log(cyanText('\n===========================================\n'))

    if (toDelete.length > 0) {
        console.log(yellowText('[DELETING...]'))
        for (const item of toDelete) {
            if (fs.existsSync(item.destPath)) {
                fs.rmSync(item.destPath, { recursive: true, force: true })
                console.log(redText(`- [${item.itemName}] Deleted`))
            } else {
                console.log(yellowText(`- [${item.itemName}] Not found`))
            }
        }
        console.log(cyanText('\n===========================================\n'))
    }

    if (doCopy) {
        console.log(yellowText('[COPYING...]\n'))
        for (const item of itemsWithStatus) {
            if (!fs.existsSync(item.sourcePath)) {
                console.log(redText(`[${item.itemName}] ERROR: Source not found`))
                continue
            }

            const destDir = path.dirname(item.destPath)
            if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true })

            console.log(purpleText(`[${item.type.toUpperCase()}] ${item.itemName}`))
            console.log(cyanText(`    From: ${item.sourcePath}`))
            console.log(cyanText(`    To:   ${item.destPath}`))

            try {
                if (item.type === 'folder') {
                    fs.cpSync(item.sourcePath, item.destPath, { recursive: true })
                } else {
                    fs.copyFileSync(item.sourcePath, item.destPath)
                }
                console.log(greenText('    [OK] Copied\n'))
            } catch (err) {
                console.log(redText(`    [FAILED] ${err.message}\n`))
            }
        }
    }

    console.log(greenText('[PROCESS FINISHED]\n'))
}

async function askOpenFolder(itemsWithStatus) {
    const openFolder = await askYesNoKey(yellowText('Open backup folder?'), 'n')
    if (openFolder) {
        const finalRepoBase = itemsWithStatus[0]?.repoBase || (CONFIG.TEST_MODE ? CONFIG.TEST_BASE_PATH : CONFIG.GITHUB_BASE_PATH)
        const windowsPath = finalRepoBase.replace(/\//g, '\\')
        exec(`explorer "${windowsPath}"`)
    }
}

async function askRunAgain() {
    console.log()
    const doAnother = await askYesNoKey(yellowText('Do you want to back up another game?'), 'n')
    return doAnother
}

async function runBackupCycle() {
    while (true) {
        console.clear()
        const game = await askGameId()

        if (!game) {
            console.log(redText('\nSaindo...'))
            break
        }

        const folderExists = await checkGameFolder(game)
        if (folderExists) {
            const doCopy = await askYesNoKey(yellowText('Copy files to backup?'), 'y')
            const itemsWithStatus = await checkBackupItems(game)
            const toDelete = await askDeletePlan(itemsWithStatus, doCopy)

            await executeBackup(itemsWithStatus, toDelete, doCopy)

            // 1. Abre a pasta se quiseres
            await askOpenFolder(itemsWithStatus)

            // 2. Pergunta se queres fazer outro (função independente)
            const doAnother = await askRunAgain()

            if (!doAnother) {
                console.log(redText('\nSaindo...'))
                break
            }
        } else {
            const tryAnother = await askYesNoKey(yellowText('Try another game?'), 'y')
            if (!tryAnother) {
                console.log(redText('\nSaindo...'))
                break
            }
        }
    }
}

// ============================================================================
// FUNÇÃO PRINCIPAL
// ============================================================================
async function main() {
    try {
        await runBackupCycle()
    } catch (err) {
        console.error(redText(`\nErro inesperado: ${err.message}`))
        process.exit(1)
    }
}

main()
