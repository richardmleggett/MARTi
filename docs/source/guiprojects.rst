.. _guiprojects:

The Projects page
=================

.. image:: images/GuiProjects.png
  :width: 800
  :alt: MARTi Projects page with the Watched folders button, Loaded samples column and View samples links
  :align: center

The Projects table shows each project's description, the number of samples currently loaded and the date of the latest
loaded analysis. Click **View samples** to open a project, or use the **Project** dropdown on the Samples page to switch
projects. You can select samples from several projects for one comparison.

In regular mode, click **Create project**, give it a name and choose from the loaded samples. Use the search field to
narrow the list, then **Select all shown** to tick the matching rows. The **Result folder** column shows where each
result is stored and can be used for sorting. Search matches sample details and excludes the folder path. Click
**Save project** to add the project to the Projects table.

Use **Manage** to change a project's display name, description or icon. The icon appears next to the project
name here and on the Samples page. Projects use a folder icon by default. You can also generate, copy, replace or remove its
sharing link. **Generate a sharing link** saves a new link immediately and shows it in the open dialog.
Removing or replacing a link shows a warning beneath the sharing controls. When you confirm, the previous URL stops
working and any replacement link appears in the dialog.
When you copy a link for a separate restricted deployment, use that server's address.
For projects defined by a list of result folders,
you can also change the selected samples. Use **Remove project** to remove the project and clear its default setting
if it had one. Result files stay on disk. If only that project watched a folder, the watch ends when you restart the GUI.
See :ref:`projects` for file locations, automatic sample selection rules and project defaults.

.. _guiwatchedfolders:

Watched folders
---------------

**Watched folders** lists the folders MARTi checks for new or updated sample results and how each folder was configured.
In regular mode, use **Browse…** to choose a folder or paste its full server path and click **Add folder**. MARTi starts
watching immediately and saves the list in ``~/.marti/watched_folders.json`` for future regular-mode launches under the
same server account.

Use **Stop watching** to remove a folder added through the GUI. Projects stay saved and result files stay on disk.
Results that another watch covers remain loaded. If a project has no loaded samples, use **Browse for results** on the
Samples page to watch the appropriate output folder again.

Use the startup options or project configuration to change folders listed under those sources. See
:ref:`restrictedmode` for shared deployments.
