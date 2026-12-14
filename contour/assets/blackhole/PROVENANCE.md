# D'ou vient ce trou noir

Le shader (`Image.txt`, `BufferA.txt` a `BufferD.txt`) vient de Shadertoy et nous a ete transmis
par un ami de Titouan. **La page d'origine reste a confirmer par lui.**

Une adaptation publiee sur GitHub ([MisterPrada/black-hole](https://github.com/MisterPrada/black-hole))
donne comme source <https://www.shadertoy.com/view/lstSRS>, et son code correspond au notre.
Je n'ai pas pu ouvrir la page moi-meme: Shadertoy renvoie une erreur 403 aux requetes
automatiques. **Il faut donc aller y lire le nom de l'auteur et la licence.**

Par defaut, un shader publie sur Shadertoy est sous
[CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/) sauf mention contraire de
l'auteur: utilisation non commerciale, avec credit, et partage a l'identique. Contour est un
remake prive, joue entre amis et jamais vendu, donc la partie non commerciale ne pose pas de
question. Reste le credit, qui se met ici une fois le nom connu.

## Les deux textures

Le shader lit deux images dans les entrees de `BufferA`:

| entree | image | role |
|--------|-------|------|
| iChannel0 | `tools/bake/tex/bruit_shadertoy.png` (256x256) | du bruit, pour la fonction de bruit d'iq |
| iChannel1 | `tools/bake/tex/gaz.jpg` (1024x1024) | marbre la couleur du disque |

Ce sont deux textures fournies par Shadertoy. Elles ont ete recuperees depuis l'adaptation citee
plus haut, faute de pouvoir atteindre Shadertoy directement. `tools/bake/tex/bruit256.png` est un
bruit que j'avais fabrique en remplacement avant de les avoir: il n'est plus utilise, et le
rendu avec les vraies textures est nettement plus chaud.
