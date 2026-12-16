/**
 * pick-project.mjs — the question `setup` asks a person at a terminal when the workspace has several
 * embed projects. It sits beside viasocket.mjs, which only asks when stdin and stdout are a terminal.
 * No dependencies.
 */
import { createInterface } from 'node:readline'

/**
 * What one typed answer means: `{ project }` for a number from the list or a project id, `{ create: true }`
 * for the number after the last project (or "n" / "new"), and null for anything else, an empty line included.
 */
export function parseProjectChoice(answer, projects) {
  const text = String(answer ?? '').trim()
  if (!text) return null
  const byId = projects.find((project) => String(project.id) === text)
  if (byId) return { project: byId }
  if (/^(n|new)$/i.test(text)) return { create: true }
  if (!/^\d+$/.test(text)) return null
  const number = Number(text)
  if (number >= 1 && number <= projects.length) return { project: projects[number - 1] }
  if (number === projects.length + 1) return { create: true }
  return null
}

/** The numbered list: every project, then the new one. */
export function projectChoices(projects, newTitle) {
  const width = String(projects.length + 1).length
  const lines = projects.map((project, index) => `  ${String(index + 1).padStart(width)}. ${project.id}  ${project.title || ''}`.trimEnd())
  lines.push(`  ${String(projects.length + 1).padStart(width)}. a new project${newTitle ? ` "${newTitle}"` : ''}`)
  return lines
}

/**
 * Shows the list and asks until the answer is one of them. Resolves to what parseProjectChoice returns,
 * or to null when the person leaves with Ctrl+C or the input ends.
 */
export function askProject({ projects, newTitle, heading, input = process.stdin, output = process.stdout }) {
  return new Promise((resolve) => {
    const rl = createInterface({ input, output })
    let settled = false
    const finish = (choice) => {
      if (settled) return
      settled = true
      rl.close()
      resolve(choice)
    }
    rl.on('SIGINT', () => {
      output.write('\n')
      finish(null)
    })
    rl.on('close', () => finish(null))
    if (heading) output.write(`${heading}\n`)
    output.write(`${projectChoices(projects, newTitle).join('\n')}\n`)
    const ask = () =>
      rl.question(`Which one? [1-${projects.length + 1}] `, (answer) => {
        const choice = parseProjectChoice(answer, projects)
        if (choice) return finish(choice)
        if (String(answer).trim()) output.write(`"${String(answer).trim()}" is not one of them.\n`)
        ask()
      })
    ask()
  })
}
