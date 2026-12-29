import { useMemo, useState } from 'react'
import { Wrench } from 'lucide-react'
import type { EnvironmentImageScan } from '@vercio/shared'
import { CodeBlock } from '@/components/common/copy-field'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  fixablePackages,
  fixPrompt,
  NODE_MANAGERS,
  nodeFixes,
  updateCommand,
  type NodeManager,
} from '@/lib/vulnerability-fixes'

interface FixTarget {
  project: string
  repositories: string[]
  images: EnvironmentImageScan[]
}

export function FixAllButton(target: FixTarget) {
  const count = useMemo(() => target.images.flatMap(fixablePackages).length, [target.images])
  if (!count) return null
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm">
          <Wrench />
          Tout corriger
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader className="text-left">
          <DialogTitle>
            {count > 1 ? `Corriger ${count} paquets` : 'Corriger un paquet'}
          </DialogTitle>
          <DialogDescription>
            La correction se fait dans le code du projet. Ensuite, envoyez-la, laissez la CI
            construire les images, puis déployez : Vercio relance l’analyse tout seul.
          </DialogDescription>
        </DialogHeader>
        <FixInstructions {...target} />
      </DialogContent>
    </Dialog>
  )
}

function FixInstructions(target: FixTarget) {
  const node = useMemo(() => nodeFixes(target.images), [target.images])
  const prompt = useMemo(() => fixPrompt(target), [target])
  const [manager, setManager] = useState<NodeManager>(node.manager)
  return (
    <div className="min-w-0 space-y-6 text-sm">
      {node.update.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-base font-semibold">Commande, dans le dépôt</h3>
          <Tabs value={manager} onValueChange={(value) => setManager(value as NodeManager)}>
            <TabsList aria-label="Gestionnaire de paquets">
              {NODE_MANAGERS.map((name) => (
                <TabsTrigger key={name} value={name}>
                  {name === 'yarn' ? 'yarn 2+' : name}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <CodeBlock wrap label="Commande" code={updateCommand(manager, node.update)} />
          <p className="text-muted-foreground">
            Elle ne met à jour que les paquets JavaScript, sans changer de version majeure. Une
            version imposée par une autre dépendance ne bouge pas : le prompt s’en occupe.
          </p>
          {node.breaking.length > 0 && (
            <p>
              À monter à la main, la version corrigée peut casser votre code :{' '}
              <span className="font-mono text-xs">{node.breaking.join(', ')}</span>
            </p>
          )}
        </section>
      )}
      <section className="space-y-2">
        <h3 className="text-base font-semibold">Prompt pour une IA</h3>
        <p className="text-muted-foreground">
          Il couvre tout : dépendances, système et images tierces. À coller dans un assistant qui a
          accès au dépôt.
        </p>
        <div className="[&_pre]:max-h-80 [&_pre]:overflow-y-auto">
          <CodeBlock wrap label="Prompt pour une IA" code={prompt} />
        </div>
      </section>
    </div>
  )
}
