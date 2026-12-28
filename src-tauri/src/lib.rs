#[cfg(target_os = "android")]
mod android_fs;
mod backups;
mod export;
mod fonts;
mod map;
mod pack;
mod storage;
mod updates;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(pack::LibraryState::default())
        .manage(export::ExportState::default())
        .register_asynchronous_uri_scheme_protocol("recolor", pack::recolor_protocol)
        .setup(|app| {
            // Previews left by an import window the app closed with.
            pack::clear_previews(app.handle());
            // And temporaries of an optimization it closed during.
            pack::clear_optimize_temp(app.handle());
            // The Library's tags, read ahead so its Tags tab opens at once.
            pack::prewarm_tags(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            pack::install_packs,
            pack::list_installed,
            pack::open_packs_dir,
            pack::uninstall_pack,
            pack::set_packs_enabled,
            pack::list_pack_contents,
            pack::load_asset,
            pack::load_pack_thumbnail,
            pack::search_library,
            pack::packs_with_category,
            pack::get_library_items,
            pack::release_library_search,
            pack::library_tags,
            pack::resolve_assets,
            pack::list_recipes,
            pack::list_maps,
            pack::measure_assets,
            pack::asset_thumbnails,
            pack::create_user_pack,
            pack::update_user_pack,
            pack::import_preview,
            pack::clear_import_previews,
            pack::import_user_assets,
            pack::user_asset_info,
            pack::edit_user_asset,
            pack::delete_user_assets,
            pack::user_pack_info,
            pack::export_user_pack,
            pack::optimize_pack,
            pack::cancel_pack_optimize,
            fonts::list_system_fonts,
            storage::storage_usage,
            storage::clear_storage,
            fonts::cached_font,
            fonts::download_font,
            map::save_map,
            map::load_map,
            export::export_begin,
            export::export_rows,
            export::export_end,
            export::export_estimate,
            map::read_image_file,
            backups::backup_write,
            backups::backup_list,
            backups::backup_read,
            backups::backup_delete,
            backups::backup_session_start,
            updates::latest_version,
            updates::open_open20_page,
        ])
        .build(tauri::generate_context!())
        .expect("error while running tauri application")
        .run(|app, event| {
            // A normal exit: the next start isn't offered to recover anything.
            if let tauri::RunEvent::Exit = event {
                backups::end_session(app);
            }
        });
}
