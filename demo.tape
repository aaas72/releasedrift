# Record with VHS: vhs demo.tape
# Uses one manual mapping so the recording does not show a local inventory.
Output demo.gif
Set Shell "bash"
Set Width 1200
Set Height 700
Set FontSize 16
Set TypingSpeed 45ms

Hide
Type "export PS1='$ ' RELEASEDRIFT_HOME=$(mktemp -d) && npm run build >/dev/null && printf 'gh: cli/cli@v2.0.0\n' > demo-map.yml && clear"
Enter
Sleep 4s
Show

Type "node dist/cli.js --help"
Enter
Sleep 3s
Type "clear"
Enter
Type "node dist/cli.js --map demo-map.yml --explain gh"
Enter
Sleep 7s

Hide
Type "rm -f demo-map.yml"
Enter
