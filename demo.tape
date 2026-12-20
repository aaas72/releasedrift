# Record with VHS: GITHUB_TOKEN=$(gh auth token) vhs demo.tape
# Uses a small manual map and hides Homebrew, so the recording does not show a local inventory.
Output demo.gif
Set Shell "bash"
Set Width 1500
Set Height 600
Set FontSize 16
Set TypingSpeed 45ms

Hide
Type "npm run build >/dev/null && printf 'gh: cli/cli@v2.0.0\njpeg-turbo: libjpeg-turbo/libjpeg-turbo@3.2.1\nlz4: lz4/lz4@v1.10.0\nada-url: ada-url/ada@v3.4.2\novhcloud-cli: ovh/ovhcloud-cli@v0.15.0\n' > demo-map.yml"
Enter
Type `N=$(command -v node); alias releasedrift="$N $PWD/dist/cli.js"; export PS1='$ ' PATH=/usr/bin:/bin RELEASEDRIFT_HOME=.demo-state; rm -rf .demo-state; clear`
Enter
Sleep 5s
Show

Type "releasedrift --map demo-map.yml"
Enter
Sleep 8s
Type "y"
Sleep 1s
Enter
Sleep 3s
Type "clear"
Enter
Type "releasedrift --map demo-map.yml --explain jpeg-turbo"
Enter
Sleep 8s

Hide
Type "rm -rf demo-map.yml .demo-state"
Enter
