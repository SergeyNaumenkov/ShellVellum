# Interactive input in Command blocks

Planned feature. A running Command block can request text from the user. Termnote pauses the execution queue, displays the prompt in a dialog and passes the submitted text back to the block as a string. Cancelling stops the chain.

## Example notebook for a full Git push

1. Stage changes with `git add .`.
2. Ask for the commit message. Keep the dialog open if the message is blank. Pass the answer as a single argument to `git commit -m $message`, preserving quotes and special characters.
3. Run `git push` only if the commit succeeded.

The user should be able to reuse the notebook without editing the command source or saving the previous commit message as the next answer.
